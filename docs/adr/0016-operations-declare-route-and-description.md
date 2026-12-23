# ADR 0016: each v2 operation declares its route and its description together

Status: accepted (2026-12-23). Amends ADR 0010.

## Context

ADR 0010 wrote the OpenAPI description as one object in `reference.ts`, beside routes declared in `app.ts`, and named what would reopen it: "a third route, or any write". #38 brings v2 to five routes, one of them a write, `POST /v2/demo-sessions`. Adding `GET /v2/members` meant editing the router, the description and the scenarios that pin it, three places that could disagree on a path or forget an operation.

## Decision

**An operation is one value: its method, its path, its description and its handlers** (`api/src/operation.ts`). The router mounts the list of operations, and the description's `paths` are derived from the same list. A route cannot ship undocumented, nor be documented at another path: the type asks for both.

The rest of ADR 0010 holds: the description is a typed object that imports what the routes use, Scalar renders it, and scenarios pin every status and permission by hand.

## Alternative set aside, again

**Generating the description from route schemas**, with `@hono/zod-openapi`. It would also derive the statuses and the bodies. But every route would move to a schema-first router, the sync query is still read by `syncTickets` with its own refusals, and the bodies are TypeScript types, not Zod schemas. Declaring route and description together removes the drift of paths and the forgotten operation, at the cost of one type.

## What would reopen it

A status or a field that ships without its documentation, which the pinned scenarios did not catch.
