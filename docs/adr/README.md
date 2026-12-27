# Architecture Decision Records

| #   | Decision | Status |
| :-- | :------- | :----- |
| [0001](0001-dedicated-repo-native-tooling.md) | A dedicated repo with each runtime's native tooling | Accepted, extended by 0013 |
| [0002](0002-authorization-by-branch.md) | Authorization by branch of the site hierarchy, filtered in SQL | Accepted |
| [0003](0003-api-keys.md) | API keys now, OAuth2 client credentials later | Accepted |
| [0004](0004-versions-and-deprecation.md) | The major version in the URL, a written list of breaking changes, a dated end for v1 | Accepted |
| [0005](0005-incremental-sync-by-cursor.md) | An incremental sync by opaque cursor, with tombstones | Accepted |
| [0006](0006-strangler-proxy.md) | Strangler by proxy, with the v2 app as the single entry point | Accepted |
| [0007](0007-legacy-migrations-own-the-schema.md) | The legacy migrations own the schema, v2 maps the existing tables | Accepted |
| [0008](0008-no-ports-while-v2-only-reads.md) | No hexagonal architecture while v2 only reads tickets | Superseded by 0012 |
| [0009](0009-entry-point-on-render.md) | The entry point on Render, beside v1 | Accepted |
| [0010](0010-reference-written-beside-the-routes.md) | An OpenAPI description written beside the routes, rendered by Scalar | Accepted, amended by 0016 |
| [0011](0011-tracing-with-deno-opentelemetry.md) | Tracing with Deno's OpenTelemetry, a sync timed by its cursor | Accepted, extended by 0022 |
| [0012](0012-rules-as-pure-functions.md) | The rules of a ticket's life as pure functions, still no ports | Accepted |
| [0013](0013-web-on-node-and-pnpm.md) | `web/` on Node and pnpm, the native tooling of a Vue front end | Accepted |
| [0014](0014-demo-sessions-not-sign-in.md) | Demo sessions signed by the API, not sign-in | Accepted |
| [0015](0015-app-on-cloudflare-workers.md) | The app on Cloudflare Workers, not Pages | Accepted |
| [0016](0016-operations-declare-route-and-description.md) | Each v2 operation declares its route and its description together | Accepted |
| [0017](0017-a-huddle-keeps-the-cursor-it-read-up-to.md) | A huddle keeps the cursor it read up to, and the zone's cursors only move on | Accepted |
| [0018](0018-etag-is-the-update-time.md) | A ticket's ETag is its update time | Accepted |
| [0019](0019-a-report-claims-its-idempotency-key-first.md) | A report claims its idempotency key before its ticket | Accepted |
| [0020](0020-a-sent-report-waits-in-the-send-queue-unchanged.md) | A sent report waits in the send queue, unchanged, never in the form | Accepted |
| [0021](0021-writes-limited-in-memory-and-reset-every-night.md) | Writes limited in the entry point's memory, and the demonstration reset every night | Accepted |
| [0022](0022-the-app-reports-to-sentry-and-traces-into-honeycomb.md) | The app reports its errors to Sentry, and traces its calls into Honeycomb | Accepted |
| [0023](0023-checkable-rules-live-in-tools.md) | A rule a tool can check lives in the tool, not in prose | Accepted |
