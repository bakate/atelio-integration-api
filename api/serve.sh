#!/bin/sh
# Deno reads OTEL_DENO before any code runs: without a Honeycomb key, tracing stays off and nothing
# is sent (ADR 0011).
if [ -n "$HONEYCOMB_API_KEY" ]; then
  export OTEL_DENO=true
  export OTEL_SERVICE_NAME=atelio-entry-point
  export OTEL_EXPORTER_OTLP_ENDPOINT="${OTEL_EXPORTER_OTLP_ENDPOINT:-https://api.honeycomb.io}"
  export OTEL_EXPORTER_OTLP_HEADERS="x-honeycomb-team=$HONEYCOMB_API_KEY"
fi
exec deno run --allow-net --allow-env "$(dirname "$0")/src/main.ts"
