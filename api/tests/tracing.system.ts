import { assertExists } from "@std/assert";
import { z } from "zod";
import { context, type SpanAttributes } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { issueApiKey } from "../src/api-keys.ts";
import { createApp } from "../src/app.ts";
import { TRACE_ATTRIBUTES } from "../src/tracing.ts";
import { createSiteHierarchy, nodeIdOf } from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";
import { TEST_SETTINGS } from "./settings.ts";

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
  const app = createApp(database, TEST_SETTINGS);

  // Deno.serve opens this span around each request, once OTEL_DENO is on.
  const call = (target: string, authorization: string) =>
    tracer.startActiveSpan("GET", async (span) => {
      const response = await app.request(target, {
        headers: { Authorization: authorization },
      });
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
    key: string,
    cursor?: string,
  ): Promise<Page> => {
    const query = new URLSearchParams({
      limit: PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
    });
    const { body, trace } = await call(
      `/v2/tickets?${query}`,
      `Bearer ${key}`,
    );
    const page = SyncPageBody.parse(body);
    return { cursor: page.next_cursor, hasMore: page.has_more, trace };
  };

  return {
    reportTwoTickets: async () => {
      await reportTicketOn("Dairy");
      await reportTicketOn("Dairy > Site A");
    },
    issueKey: async (integrationClient: string): Promise<string> => {
      const issued = await issueApiKey(database, {
        integrationClient,
        permissions: ["tickets:read"],
        scopeNodeId: nodeIdOf("Dairy"),
      });
      assertExists(issued);
      return issued.key;
    },
    syncToEnd: async (
      { key, cursor, pauseMilliseconds }: Readonly<
        { key: string; cursor?: string; pauseMilliseconds: number }
      >,
    ): Promise<Readonly<{ traces: ReadonlyArray<Trace>; cursor: string }>> => {
      const traces: Array<Trace> = [];
      let page = await requestPage(key, cursor);
      traces.push(page.trace);
      while (page.hasMore) {
        await pause(pauseMilliseconds);
        page = await requestPage(key, page.cursor);
        traces.push(page.trace);
      }
      return { traces, cursor: page.cursor };
    },
    pause,
    syncWithUnknownKey: async (): Promise<Trace> =>
      (await call("/v2/tickets", "Bearer atelio_unknown")).trace,
    organisationToken: ORGANISATION_TOKEN,
    callDownV1: async (): Promise<Trace> =>
      (await call(
        "/v1/tickets?offset=0&limit=2",
        `Token ${ORGANISATION_TOKEN}`,
      )).trace,
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
