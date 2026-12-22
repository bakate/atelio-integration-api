import { type Attributes, trace } from "@opentelemetry/api";
import { createMiddleware } from "hono/factory";
import { routePath } from "hono/route";

type ApiVersion = "v1" | "v2";

export const TRACE_ATTRIBUTES = {
  apiVersion: "atelio.api_version",
  route: "http.route",
  integrationClient: "atelio.integration_client",
  syncDuration: "atelio.sync.duration_ms",
} as const;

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
