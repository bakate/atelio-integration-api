import { assertExists } from "@std/assert";
import { z } from "zod";
import { context, type SpanAttributes } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { TRACE_ATTRIBUTES } from "../src/tracing.ts";
import { type Caller, type ConnectedClient, createCallers } from "./callers.ts";
import { createSiteHierarchy } from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";

type Trace = Readonly<{
  name: string;
  apiVersion: unknown;
  route: unknown;
  integrationClient: unknown;
  syncDurationMilliseconds: unknown;
  values: ReadonlyArray<string>;
}>;

type Page = Readonly<{ cursor: string; hasMore: boolean; trace: Trace }>;

const PAGE_SIZE = "1";

const ORGANISATION_TOKEN = "organisation-token";

const SyncPageBody = z.object({
  next_cursor: z.string(),
  has_more: z.boolean(),
});

const exporter = new InMemorySpanExporter();
const tracer = new BasicTracerProvider({
  spanProcessors: [new SimpleSpanProcessor(exporter)],
}).getTracer("deno-serve-stand-in");
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());

const readTrace = (name: string, attributes: SpanAttributes): Trace => ({
  name,
  apiVersion: attributes[TRACE_ATTRIBUTES.apiVersion],
  route: attributes[TRACE_ATTRIBUTES.route],
  integrationClient: attributes[TRACE_ATTRIBUTES.integrationClient],
  syncDurationMilliseconds: attributes[TRACE_ATTRIBUTES.syncDuration],
  values: Object.values(attributes).map(String),
});

const pause = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  const { reportTicketOn } = await createSiteHierarchy(database);
  const { connectClient, withCredential } = createCallers(database);

  // Deno.serve opens this span around each request, once OTEL_DENO is on.
  const call = (caller: Caller, target: string) =>
    tracer.startActiveSpan("GET", async (span) => {
      const response = await caller.request(target);
      span.end();
      const finished = exporter.getFinishedSpans().find((finished) =>
        finished.spanContext().spanId === span.spanContext().spanId
      );
      assertExists(finished);
      const body: unknown = await response.json();
      return {
        body,
        trace: readTrace(finished.name, finished.attributes),
      };
    });

  const requestPage = async (
    client: Caller,
    cursor?: string,
  ): Promise<Page> => {
    const query = new URLSearchParams({
      limit: PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
    });
    const { body, trace } = await call(client, `/v2/tickets?${query}`);
    const page = SyncPageBody.parse(body);
    return { cursor: page.next_cursor, hasMore: page.has_more, trace };
  };

  return {
    reportTwoTickets: async () => {
      await reportTicketOn("Dairy");
      await reportTicketOn("Dairy > Site A");
    },
    connectClient: (integrationClient: string): Promise<ConnectedClient> =>
      connectClient({ scope: "Dairy", integrationClient }),
    syncToEnd: async (
      { client, cursor, pauseMilliseconds }: Readonly<
        { client: Caller; cursor?: string; pauseMilliseconds: number }
      >,
    ): Promise<Readonly<{ traces: ReadonlyArray<Trace>; cursor: string }>> => {
      const traces: Array<Trace> = [];
      let page = await requestPage(client, cursor);
      traces.push(page.trace);
      while (page.hasMore) {
        await pause(pauseMilliseconds);
        page = await requestPage(client, page.cursor);
        traces.push(page.trace);
      }
      return { traces, cursor: page.cursor };
    },
    pause,
    syncWithUnknownKey: async (): Promise<Trace> =>
      (await call(withCredential("Bearer atelio_unknown"), "/v2/tickets"))
        .trace,
    organisationToken: ORGANISATION_TOKEN,
    callDownV1: async (): Promise<Trace> =>
      (await call(
        withCredential(`Token ${ORGANISATION_TOKEN}`),
        "/v1/tickets?offset=0&limit=2",
      )).trace,
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
