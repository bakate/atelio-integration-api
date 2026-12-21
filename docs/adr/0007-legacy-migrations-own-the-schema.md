# ADR 0007: the legacy migrations own the schema

Status: accepted (2026-12-21)

## Context

v1 and v2 read the same PostgreSQL database. If both could change its tables, each would discover the other's changes in production. One side has to own the schema, and the other has to follow it.

The schema also carries two rules that v2's promise rests on: every change to a ticket moves its update time, and a deleted ticket leaves a tombstone. Django is not the only writer, since `demo-sync` changes tickets while a sync runs, so a rule that lived in Django's models would not hold for everyone.

## Decision

**The Django app in `legacy/` owns the schema.** Its migrations are the only way a table, an index or a trigger changes, including those only v2 needs.

**v2 follows by mapping.** `api/src/schema.ts` describes to Drizzle the columns v2 uses. It never generates or runs a migration: `drizzle-kit` is not installed. The Deno tests run against a database the legacy migrations created, and read back every mapped column of a loaded history, so a mapping that no longer matches fails CI. The generator writes through the same mapping.

**The rules on tickets are triggers**, created by a migration, so they hold whoever writes:

- an update sets `updated_at` to the current time, and always later than the previous version's;
- a `DELETE` keeps the row and sets its `deleted_at`, equal to its `updated_at`. That row is the tombstone;
- a tombstone never changes: updating or deleting it again does nothing, so an application that saves a copy it read before the deletion cannot bring the ticket back.

An insert keeps the times it is given, which is how the generator writes a past.

**The site hierarchy is one table, `node`, with a materialized path**: the ids from the organisation down to the node, each followed by a slash, such as `1/2/14/`. A branch is every path that starts with its node's path (`path ^@ '1/2/'`). The last slash, which a constraint requires, keeps `1/20/` out of the branch of `1/2/`; the C collation lets an ordinary index serve the search when the path is given as a value.

In v2, only `isInScope` (`api/src/scope.ts`) knows about paths. It takes the id of the scope's node, not its path, because a path written without its last slash, or empty, would silently widen the scope, while an unknown id selects nothing. The database then looks the path up while it runs the query, so it reads the whole `node` table instead of the index: negligible for a few hundred nodes, to measure again at tens of thousands.

## Alternatives set aside

- **v2 owning the schema.** v1 would then depend on its successor, and the legacy service would have to change to let v2 exist.
- **`ltree` for the hierarchy.** It answers richer queries, such as patterns and ancestors, but needs an extension and a custom type in both Django and Drizzle. A scope only asks for a prefix.
- **Django's `auto_now` and an overridden `delete()`.** Bulk updates and other writers bypass both, and each change they miss is a lost or a ghost ticket.

## Consequences

- A v2 change that needs a column or a table, such as the API keys, starts with a migration in `legacy/`.
- The Deno tests need the legacy migrations applied first, so Deno's CI job also installs uv.
- After saving a ticket, Django code reloads it to see the times the triggers wrote.
- A `DELETE` on tickets reports 0 rows, because its trigger cancels it: the count cannot tell "deleted" from "unknown".
- Tickets can no longer be removed with a `DELETE`. Purging expired tombstones, if ADR 0005 asks for it, will have to disable the trigger or use `TRUNCATE`, as the generator does.
- Moving a node would mean rewriting the paths of its whole branch. Nothing moves in milestone 1.
- A change committed late can still carry an update time earlier than one already read: the trigger does not solve that, and ADR 0005 decides it.

## What would reopen it

Retiring v1: the schema then needs a new owner, and v2 is the natural one.
