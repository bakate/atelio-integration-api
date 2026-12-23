# ADR 0008: no hexagonal architecture while v2 only reads tickets

Status: superseded by [ADR 0012](0012-rules-as-pure-functions.md) (2026-12-23): writing through the API, its first trigger, has happened. Accepted on 2026-12-21.

## Context

The template I usually start from has a hexagonal architecture: the domain sits at the centre, behind ports, and the technologies around it can be replaced without touching it. ADR 0001 set the template aside for its tools, and listed what this repo keeps from it. It did not say what became of the architecture. This ADR does.

Ports earn their cost when there is a domain to protect, and a technology likely to change. In milestone 1, v2 has little of either:

- It only reads tickets. Their life, from reported to closed, is where the rules are, and writing through the API is out of scope.
- Its two main rules live in PostgreSQL on purpose. The scope is a condition of the query (ADR 0002), and triggers move the update times and keep the tombstones, for v1 as well as v2 (ADR 0007).

## Decision

**v2 has no ports.** Its modules query PostgreSQL through Drizzle directly, and receive the database as a parameter.

The coupling is accepted, and kept where it can be seen:

| Technology | Where v2 depends on it | What replacing it would take |
| :--------- | :--------------------- | :--------------------------- |
| Deno       | The two programs, `main.ts` and `admin.ts`, the URLs of the database and of v1, the test runner | Little: the spec keeps Node as a fallback |
| Hono       | `app.ts`, `problem.ts`, `v1-proxy.ts` | Rewriting the routes and the proxy |
| Drizzle    | `schema.ts`, `database.ts` and the modules that query: `api-keys.ts`, `ticket-sync.ts`, `tickets.ts`, `scope.ts` | Rewriting those queries |
| PostgreSQL | The queries, and the triggers and constraints of the legacy migrations | Rebuilding the guarantees both APIs rest on |

What protects a change of technology is the tests: the scenarios go through HTTP and the admin command, so they say what must stay true whatever is underneath.

## Alternatives set aside

- **A hexagonal architecture from the start.** A port for tickets would have one adapter, and hide the query without making it replaceable: each new adapter would have to write the scope again. It would be a habit, not the answer to a problem this project has.
- **An in-memory adapter for the tests.** They would run faster, but the promise that no ticket is lost depends on how PostgreSQL behaves when writes are concurrent, which a fake cannot show.

## Consequences

- There is less code to read, and no mapping between a domain model and the rows.
- The rules on API keys, such as "a revoked key is never rotated", are written in the queries of `api-keys.ts`. Testing them needs the database.
- Introducing ports later means moving code, not only adding some. The scenarios are what makes that safe.

## What would reopen it

- **Writes through the API**, such as the actions resource or a change of a ticket's state: v2 would then hold rules that deserve a core without Drizzle or Hono.
- A second source of tickets or of API keys: two adapters make a real port.
- The same rule written in several queries.

The first ports would be the store of API keys and the reading of tickets, around `authorize`, which is already a pure function.
