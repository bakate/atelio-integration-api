import { assertExists } from "@std/assert";
import { z } from "zod";
import { context, type SpanAttributes, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { TRACE_ATTRIBUTES } from "../src/tracing.ts";
import { type Caller, type ConnectedClient, createCallers } from "./callers.ts";
import {
  createSiteHierarchy,
  enrolMember,
  nodeIdOf,
} from "./site-hierarchy.ts";
import { openTestDatabase } from "./test-database.ts";

type Trace = Readonly<{
  name: string;
  apiVersion: unknown;
  route: unknown;
  integrationClient: unknown;
  syncDurationMilliseconds: unknown;
  reportedToTakenOnMilliseconds: unknown;
  values: ReadonlyArray<string>;
}>;

type InnerSpan = Readonly<{ name: string; databaseSystem: unknown }>;

type Page = Readonly<{ cursor: string; hasMore: boolean; trace: Trace }>;

const PAGE_SIZE = "1";

const ORGANISATION_TOKEN = "organisation-token";

const ZONE = "Dairy > Site A > Packaging";
const LINE = "Dairy > Site A > Packaging > Line 1";

const SyncPageBody = z.object({
  next_cursor: z.string(),
  has_more: z.boolean(),
});

const TicketTimes = z.object({
  reported_at: z.string(),
  updated_at: z.string(),
});

const exporter = new InMemorySpanExporter();
// Deno registers its provider globally once OTEL_DENO is on: the entry point's spans reach it there.
trace.setGlobalTracerProvider(
  new BasicTracerProvider({
    spanProcessors: [new SimpleSpanProcessor(exporter)],
  }),
);
const tracer = trace.getTracer("deno-serve-stand-in");
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());

const readTrace = (name: string, attributes: SpanAttributes): Trace => ({
  name,
  apiVersion: attributes[TRACE_ATTRIBUTES.apiVersion],
  route: attributes[TRACE_ATTRIBUTES.route],
  integrationClient: attributes[TRACE_ATTRIBUTES.integrationClient],
  syncDurationMilliseconds: attributes[TRACE_ATTRIBUTES.syncDuration],
  reportedToTakenOnMilliseconds: attributes[TRACE_ATTRIBUTES.reportedToTakenOn],
  values: Object.values(attributes).map(String),
});

const pause = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export const createSystemUnderTest = async () => {
  const testDatabase = await openTestDatabase();
  const { database } = testDatabase;
  const { reportTicketOn } = await createSiteHierarchy(database);
  const { connectClient, withCredential, pickMember } = createCallers(
    database,
  );

  // Deno.serve opens this span around each request, once OTEL_DENO is on.
  const call = (
    { caller, target, init = {} }: Readonly<
      { caller: Caller; target: string; init?: RequestInit }
    >,
  ) =>
    tracer.startActiveSpan(init.method ?? "GET", async (span) => {
      const response = await caller.request(target, init);
      span.end();
      const { spanId } = span.spanContext();
      const finishedSpans = exporter.getFinishedSpans();
      const finished = finishedSpans.find((finished) =>
        finished.spanContext().spanId === spanId
      );
      assertExists(finished);
      const innerSpans: ReadonlyArray<InnerSpan> = finishedSpans
        .filter((inner) => inner.parentSpanContext?.spanId === spanId)
        .map((inner) => ({
          name: inner.name,
          databaseSystem: inner.attributes[TRACE_ATTRIBUTES.databaseSystem],
        }));
      const body: unknown = await response.json();
      return {
        body,
        trace: readTrace(finished.name, finished.attributes),
        innerSpans,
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
    const { body, trace } = await call({
      caller: client,
      target: `/v2/tickets?${query}`,
    });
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
    operator: async () =>
      pickMember(await enrolMember(database, { role: "operator", node: LINE })),
    teamLead: async () =>
      pickMember(
        await enrolMember(database, { role: "team_lead", node: ZONE }),
      ),
    givenTicketReportedOnTheLine: () => reportTicketOn(LINE),
    reportADeviation: async (operator: Caller) =>
      (await call({
        caller: operator,
        target: "/v2/tickets",
        init: {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            node_id: nodeIdOf(LINE),
            category: "safety",
            title: "Guard rail missing",
          }),
        },
      })).innerSpans,
    takeOnTheTicketOfTheLine: async (teamLead: Caller) => {
      const target = `/v2/tickets/${nodeIdOf(LINE)}`;
      const read = await teamLead.request(target);
      await read.body?.cancel();
      const { body, trace, innerSpans } = await call({
        caller: teamLead,
        target: `${target}/take-on`,
        init: {
          method: "POST",
          headers: { "If-Match": read.headers.get("ETag") ?? "" },
        },
      });
      const times = TicketTimes.parse(body);
      return {
        trace,
        innerSpans,
        reportedToTakenOn: Temporal.Instant.from(times.updated_at)
          .since(times.reported_at)
          .total("milliseconds"),
      };
    },
    syncWithUnknownKey: async (): Promise<Trace> =>
      (await call({
        caller: withCredential("Bearer atelio_unknown"),
        target: "/v2/tickets",
      }))
        .trace,
    organisationToken: ORGANISATION_TOKEN,
    callDownV1: async (): Promise<Trace> =>
      (await call({
        caller: withCredential(`Token ${ORGANISATION_TOKEN}`),
        target: "/v1/tickets?offset=0&limit=2",
      })).trace,
    [Symbol.asyncDispose]: () => testDatabase[Symbol.asyncDispose](),
  };
};
