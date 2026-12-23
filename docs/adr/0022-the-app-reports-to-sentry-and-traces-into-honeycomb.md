# ADR 0022: the app reports its errors to Sentry, and traces its calls into Honeycomb

Status: accepted (2026-12-23)

## Context

The spec (#34) asks for the app's errors to be reported, and for a write to be followed from the operator's tap to PostgreSQL (#45). ADR 0011 traces the entry point alone, and names a second service to trace as what would reopen it. Deno continues a `traceparent` it receives, but the trace stopped at the entry point: postgres.js is not instrumented, and Drizzle's own tracer is never switched on.

The app is static files on Cloudflare Workers (ADR 0015): whatever it sends, it sends from the browser, with what its bundle holds.

## Decision

**Sentry reports the app's errors**, on its free plan, once `VITE_SENTRY_DSN` is set at build time. The SDK is loaded only then. Each report carries the commit Workers Builds built, `WORKERS_CI_COMMIT_SHA`, as its release, and its environment from the branch, `WORKERS_CI_BRANCH`: `production` for `main`, `preview` for any other branch, `development` outside Workers Builds. Sentry would otherwise file every error under `production`. A component's props are not attached, so a member's typed text never leaves with an error.

**The app opens a span for each call to v2, sends its `traceparent`, and exports the span to Honeycomb itself**, over OTLP in JSON, once `VITE_HONEYCOMB_API_KEY` is set. The span holds the method, the URL and the status, never a body. The key is an ingest key: it can only send spans, never read them, so it may ship in the bundle. Without the key, the app sends no `traceparent` and exports nothing.

**v2 opens a PostgreSQL span around each ticket write**, the report and the three commands, inside the request's span. The take-on records `atelio.ticket.reported_to_taken_on_ms`, the time from reported to taken on, for the README's query.

## Alternatives set aside

- **Sentry's own tracing, propagating its trace to v2.** The app's span would live in Sentry and v2's in Honeycomb: no single tool would show the trace from the tap to the database.
- **The OpenTelemetry web SDK.** A tracer provider, an exporter and the fetch instrumentation, for one span per call: about a hundred lines of our own do it without them.
- **A span per SQL statement**, by wrapping postgres.js. Its transactions hand Drizzle a new client, so the wrapper would have to follow them; a span per write says where the time goes, which is what the trace is for.

## Consequences

- Anyone who reads the bundle can send spans to the Honeycomb environment, within its free plan's quota. A new ingest key stops them.
- With the key set, a call without a credential, such as the wake-up, becomes one CORS preflight longer.
- A call v2 never answers is still exported, without a status and marked as an error.

## What would reopen it

- Spans of the app's own work, such as saving a draft: then the web SDK, rather than more code of our own.
- Junk sent with the ingest key: a collector of our own in front of Honeycomb.
