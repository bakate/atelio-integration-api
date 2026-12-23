import { type Attributes, SpanKind, trace } from "@opentelemetry/api";
import { createMiddleware } from "hono/factory";
import { routePath } from "hono/route";
import type { Ticket } from "./tickets.ts";

type ApiVersion = "v1" | "v2";

export const TRACE_ATTRIBUTES = {
  apiVersion: "atelio.api_version",
  route: "http.route",
  integrationClient: "atelio.integration_client",
  syncDuration: "atelio.sync.duration_ms",
  reportedToTakenOn: "atelio.ticket.reported_to_taken_on_ms",
  databaseSystem: "db.system.name",
} as const;

export const DATABASE_SYSTEM = "postgresql";

// Deno opens the span of each request, with its method, URL and status, only when OTEL_DENO is on:
// otherwise there is no active span, and nothing is recorded or sent (ADR 0011).
const annotateRequest = (attributes: Attributes): void => {
  trace.getActiveSpan()?.setAttributes(attributes);
};

export const traceRequest = (version: ApiVersion) =>
  createMiddleware(async (context, next) => {
    await next();
    const route = routePath(context, -1);
    trace.getActiveSpan()
      ?.setAttributes({
        [TRACE_ATTRIBUTES.apiVersion]: version,
        [TRACE_ATTRIBUTES.route]: route,
      })
      .updateName(`${context.req.method} ${route}`);
  });

// Security: the integration client names who calls; the API key itself never enters a trace.
export const traceIntegrationClient = (integrationClient: string): void =>
  annotateRequest({ [TRACE_ATTRIBUTES.integrationClient]: integrationClient });

export const traceCompletedSync = (duration: Temporal.Duration): void =>
  annotateRequest({
    [TRACE_ATTRIBUTES.syncDuration]: duration.total("milliseconds"),
  });

export const traceTakenOn = ({ reported_at, updated_at }: Ticket): void =>
  annotateRequest({
    [TRACE_ATTRIBUTES.reportedToTakenOn]: Temporal.Instant.from(updated_at)
      .since(reported_at)
      .total("milliseconds"),
  });

// postgres.js is not instrumented, and Drizzle's own tracer is never switched on: without this
// span, a trace would stop at the entry point.
export const traceDatabase = <Result>(
  write: string,
  work: () => Promise<Result>,
): Promise<Result> =>
  trace.getTracer("atelio-entry-point").startActiveSpan(
    `PostgreSQL ${write}`,
    {
      kind: SpanKind.CLIENT,
      attributes: { [TRACE_ATTRIBUTES.databaseSystem]: DATABASE_SYSTEM },
    },
    async (span) => {
      try {
        return await work();
      } finally {
        span.end();
      }
    },
  );
