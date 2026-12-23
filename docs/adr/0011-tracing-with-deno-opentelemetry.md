# ADR 0011: tracing with Deno's OpenTelemetry, a sync timed by its cursor

Status: accepted (2026-12-22), extended by ADR 0022

## Context

Two of the README's metrics need traces: the share of traffic on v2, which says when v1 can be retired, and the p95 of an incremental sync, which says when it degrades (#12). Honeycomb's free plan receives OpenTelemetry traces.

Deno has OpenTelemetry built in. With `OTEL_DENO=true`, it opens a span for each request `Deno.serve` receives and for each `fetch`, the call to v1 included, in the same trace. It records the method, the URL and the status, never a header, and exports them over OTLP. It reads `OTEL_DENO` before any code runs.

An incremental sync is several requests, each its own trace: no span covers the whole sync.

## Decision

**Deno's built-in OpenTelemetry, switched on by the Honeycomb key alone.** `api/serve.sh` starts the entry point and sets `OTEL_DENO` and the OTLP headers only when `HONEYCOMB_API_KEY` is set. Without it, no span is opened and nothing is sent.

**Honeycomb receives the traces**, on its free plan. Both metrics are one query on the spans' attributes: a percentile of `atelio.sync.duration_ms`, and the average of a calculated field over `atelio.api_version`. Grouping by `atelio.integration_client`, one value per client, costs nothing more. Only `api/serve.sh` knows Honeycomb: its endpoint and the `x-honeycomb-team` header.

**The entry point adds to the span Deno opened** (`tracing.ts`): `atelio.api_version`, `http.route`, which also names the span, and `atelio.integration_client` once the API key is authenticated. The API key and the organisation token are headers, so they never enter a trace.

**The cursor carries the start of its sync while the sync goes on.** Its content ends with that time on every page where `has_more` is true; the last page's cursor has none, so the next sync, started from it, is timed from its own first page. That last page records `atelio.sync.duration_ms`, from the first page to the last. Cursors issued before this change have no start, and still read.

## Alternatives set aside

- **Grafana Cloud, its traces in Tempo**, also free. A percentile over a span attribute first needs metrics derived from the spans, which is one more thing to configure for two numbers.
- **The OpenTelemetry SDK from npm**, configured in code from the environment. It needs an exporter, a context manager and a tracer provider, and it instruments neither `Deno.serve` nor `fetch` itself.
- **A span opened by the client around its whole sync**, its context sent in `traceparent`. Only clients that export to Honeycomb would be timed, and an integration client does not.
- **The p95 of a page.** It is easy to read, but a sync that grows by one page each week would look stable.

## Consequences

- The sync's start is not signed, like the rest of the cursor (ADR 0005): a client can change it, which only skews its own durations.
- A continuing cursor is a few bytes longer. The cursor kept between two syncs does not change.
- A sync abandoned before its last page records no duration. One resumed later from a cursor in the middle counts the pause too, and lifts the p95.
- Deno also exports its metrics and the console's logs to Honeycomb. None of them holds a key.

## What would reopen it

- A second service to trace, or a tracing provider other than Honeycomb: the same OTLP export, with another endpoint and header in `api/serve.sh`, and the README's queries rewritten.
- Clients that need their sync timed from their side: `traceparent` from the client.
