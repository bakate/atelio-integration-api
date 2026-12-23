# ADR 0010: an OpenAPI description written beside the routes, rendered by Scalar

Status: accepted (2026-12-22), amended by ADR 0016

## Context

A new integrator should make a first successful call quickly (spec #14, story 27). The usual answer is an interactive reference rendered from an OpenAPI description. The description has to stay true to what v2 answers, and v2 has two read routes.

## Decision

**The description is a typed object in `api/src/reference.ts`, served at `/v2/openapi.json`.** It imports what the routes use instead of copying it: the problems of `v2Problems`, the page limits, every reason a sync request is refused, and the ticket enums of the schema. A change to one of these reaches the reference.

**Scalar renders it at `/v2/reference`**, through `@scalar/hono-api-reference`. The page loads Scalar's script from its CDN, so the entry point serves one small HTML page. Both answer without an API key.

**Scenarios pin what it documents**: every status of each operation, every reason a sync is refused, and the permission each operation asks for. They compare the description with the spec, not with the routes: a route that starts answering a new status must be documented by hand, and the scenarios updated with it.

## Alternatives set aside

- **Generating the description from the routes**, with `@hono/zod-openapi` or `hono-openapi`. Nothing could drift, but each route would have to be rewritten around a schema-first router, and the sync query is read by `syncTickets`, not by the route. A rewrite for two routes.
- **A YAML file.** The same text, without the imports: each limit and error would be written twice.
- **Swagger UI or Redoc.** Either would do. Scalar's client tries a call from the page, with the key, which is the first successful call we want.

## Consequences

- A field added to `Ticket` must be added to the description by hand: the scenarios check statuses and permissions, not every field.
- Without access to Scalar's CDN, the page is blank. The description itself stays available.

## What would reopen it

- A third route, or any write: generating from the route schemas would then cost less than keeping the description by hand.
- A field that ships in v2 without its documentation.
