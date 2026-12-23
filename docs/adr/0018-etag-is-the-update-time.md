# ADR 0018: a ticket's ETag is its update time

Status: accepted (2026-12-23).

## Context

#8 served a ticket with an `ETag` computed by Hono, a hash of the body, so that `If-None-Match` answers 304. #41 adds commands on a ticket, each requiring `If-Match` (#34), and ADR 0012 makes the version sent a condition of the `UPDATE` itself, so a change committed since is never overwritten. A hash of the body cannot be a condition in SQL. And the huddle screen must act on the version it showed, from the huddle's own answer: reading the ticket again before acting would fetch a colleague's change, then overwrite it.

## Decision

**A ticket's `ETag` is its `updated_at`, quoted, a strong entity tag** (`api/src/ticket-version.ts`); a tombstone's, its `deleted_at`. The update-time trigger moves `updated_at` on every change, at least by a microsecond (ADR 0007), so two versions never share a tag. A command compares the tag with the version it read, then writes on the condition that `updated_at` is still that version. The reference documents what the tag is, so a client holding a ticket, from a sync or the huddle, can act on it without reading it again.

## Alternatives set aside

- **Hono's hash of the body**, kept for reads, and a version column for writes: two tags for one ticket, which a client could not send back interchangeably.
- **A version counter column.** It would need a legacy migration and a trigger to keep it, for what `updated_at` already guarantees.
- **An opaque tag**, such as `updated_at` encoded. Opacity would hide nothing a ticket does not already show, and the app would still need the huddle to carry it.

## Consequences

- A field added to the ticket keeps its tag: a client holding the old body gets a 304 until the ticket changes, which an additive change allows (ADR 0004).
- Comparison is exact, as RFC 9110 asks of `If-Match`: any other writing of the time, or `*`, answers 412 with the current version.
