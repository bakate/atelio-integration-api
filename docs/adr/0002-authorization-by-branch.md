# ADR 0002: authorization by branch of the site hierarchy, filtered in SQL

Status: accepted (2026-12-21)

## Context

v1's organisation token sees every site, so a division cannot give its BI access to its own sites only. v2 needs a narrower access, that follows how a customer is organised: a division, a site, a zone or a line.

Two questions are easy to blend: who calls, and what that caller may read. A handler that answers both in passing can forget one of them, and the omission shows no error, only another division's tickets.

## Decision

**A scope is one branch of the site hierarchy**, held as the id of its node. A key scoped to a division sees the tickets of the division, its sites, zones and lines, including the sites added to it later.

**Authentication and authorization are two functions**:

- `authenticate` (`api/src/api-keys.ts`) says who calls: the API key a credential stands for, or nothing, answered with 401;
- `authorize` (`api/src/scope.ts`) says where that caller holds a permission: its scope, or nothing, answered with 403. It reads only the caller's permissions and the node of its branch, never the shape of an API key.

A handler learns the scope from `authorize` alone, so it cannot query tickets without having asked for a permission. The type says so: a query on tickets takes a `Scope`, which only `authorize` makes, and a node's id in its place does not compile.

**The scope is a condition of the SQL query** (`isInScope`, ADR 0007), never a filter on rows already loaded. A ticket outside the scope does not leave the database: it cannot leak through a count, a page size, a log or a forgotten filter.

## Alternatives set aside

- **A list of sites per key.** Too coarse for a zone or a line, and too fragile for a division: each new site would have to be added to every key, and one forgotten is a silent hole in the BI's figures.
- **Filtering after loading.** Simpler to write, but pages would come back with fewer tickets than asked, the cost would grow with the organisation rather than the scope, and every new endpoint would have to remember the filter.
- **PostgreSQL's row-level security.** It would hold even for a query that forgets the scope, but needs a setting per transaction and a role apart from v1's, on a schema the legacy service owns. Too much for one resource.

## Consequences

- A key has one scope. An integration client that needs two divisions of an organisation takes two keys, or a scope on the organisation.
- Every query on tickets must include `isInScope`; the e2e scenarios check it for each endpoint.
- A ticket attached to the organisation itself is only seen by a key scoped to the organisation.

## What would reopen it

- Integration clients that need several branches in one key.
- Several resources, or several teams writing queries: row-level security would then be worth its cost.
- Access that depends on something other than the place, such as the category of a ticket.
