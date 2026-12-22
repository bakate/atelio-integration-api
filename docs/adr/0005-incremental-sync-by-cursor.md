# ADR 0005: an incremental sync by opaque cursor, with tombstones

Status: accepted (2026-12-21)

## Context

A data team copies its tickets into its BI while people keep changing them. v1 gives it pages by offset, latest update first, and the copy comes out wrong.

An offset counts rows from the top of a list, and says nothing about which ones were read. When the list moves between two pages, the same offset points elsewhere. Take tickets A, B, C, D, read two at a time:

| Between the two pages | The list becomes | The second page returns | Effect |
| :-------------------- | :--------------- | :---------------------- | :----- |
| Nothing | A B C D | C D | None |
| D, not read yet, is updated | D A B C | B C | D is a **lost ticket**, B a **duplicated ticket** |
| A, already read, is deleted | B C D | D | C is a **lost ticket** |

A deleted ticket also vanishes without a word, so the customer's copy keeps it: a **ghost ticket**.

The modeling left questions open ([hot spots](../modeling/hot-spots.md) HS1 to HS4): tickets that change node, changes committed late, how to start the next sync, how long tombstones are kept.

## Decision

**`GET /v2/tickets` returns changes, oldest first, by `(updated_at, id)`.** `updated_after` starts a sync strictly after a time; without it, the sync starts from the beginning. `cursor` continues one. `limit` sets the page size: 50 by default, 200 at most, as in v1.

**A cursor is a position, not a count.** It holds the update time and the id of the last change read, and the next page is what comes after. While a sync goes on, it also holds when the sync started, to time it (ADR 0011). Rows moving elsewhere in the list cannot shift it. A ticket that changes gets a later update time, so it moves ahead of the cursor, never behind it: it is still to be read, in its newer version. The id settles the order of tickets changed at the same time.

**The promise is: no lost ticket, and never the same ticket version twice.** It is not "each ticket once": a ticket changed during the sync may come back in its newer version, so clients upsert by `id`.

**A deleted ticket comes back as a tombstone**, `{ "id", "deleted_at" }`, in the same list and order as the tickets, in the key's scope only. `deleted_at` tells it from a ticket. A client may receive the tombstone of a ticket it never had, and ignores it.

### Starting the next sync (HS3)

**Every page returns `next_cursor`, the last one included; `has_more` says whether to go on now.** When `has_more` is false, the client keeps `next_cursor` and starts its next sync from it. With nothing new, it gets the same cursor back.

### Changes committed late (HS2)

An update time is taken when the change is written, but the change is only visible once its transaction commits. A slow transaction can therefore reveal a change older than one already read, behind the cursor: a lost ticket.

**A sync stops at the start of the oldest transaction still open.** A change never has an update time earlier than the start of its transaction, so before that limit everything is committed. What lies after it waits for a later page or sync. `syncTickets` reads the limit in `pg_stat_activity`, then the tickets, in that order: a transaction that ends in between is seen by the second read.

This rests on update times coming from the clock at the time of the write. The triggers already did that for updates and deletions (ADR 0007); migration 0004 does it for reports.

### Keeping tombstones (HS4)

**Tombstones are kept without limit in milestone 1.** A cursor therefore never expires. Purging them later means refusing the cursors older than the purge, so that their clients start again instead of keeping ghost tickets.

### Refusing a cursor

A cursor carries a checksum: edited or truncated, it answers 400. **The checksum is not a signature.** The code is public, so a client can build a valid cursor, which only chooses where to start, as `updated_after` does. The scope is never read from a cursor: the query takes it from the API key (ADR 0002).

A cursor also carries the node of the scope it was read in, and answers 400 with a key on another scope. A client whose new key covers more sites would otherwise continue from its position, and never receive their older tickets. A rotated key keeps its scope, so its cursors too.

## Alternatives set aside

- **Offset pagination, oldest first.** Updates would no longer duplicate tickets, but each one, like each deletion, would still shift the rest and lose one.
- **A fixed delay**, such as never returning the last 30 seconds. Simpler, but it delays every sync, and still loses the change of a transaction that lasts 31.
- **A cursor over transaction ids** (`xid8`). It would not depend on the clock, but needs one more column, and an order that `updated_after` and clients cannot read.
- **A lock shared by writers, that each sync waits for.** One slow transaction would then block every other writer of v1.
- **A signed cursor (HMAC).** It would protect a secret that gives nothing away, and replacing that secret would invalidate the cursor every client keeps between two syncs.
- **Leaving `next_cursor` out of the last page.** The usual way to say "the end", but the client would have to remember the cursor before it, and would receive that page again.

## Consequences

- A transaction left open, even one that only reads, holds back what every sync returns. Tickets come late, never lost: a sync that stays empty while tickets change is the sign to look for one.
- v2 must see the transactions of every writer. PostgreSQL hides those of other roles, so v1 and v2 connect with the same role, or v2's is granted `pg_read_all_stats`. To check when deploying (#10). v2 must also read the primary, never a replica.
- `syncTickets` must not run in a `REPEATABLE READ` or `SERIALIZABLE` transaction: its two reads would share one snapshot, and a change committed between them would be lost.
- Prepared transactions (`PREPARE TRANSACTION`) are not seen. Nothing here uses them.
- A row inserted with a chosen update time, as the generator does, can land behind the cursors already given. Load a history before syncing, or start again after.
- If the server's clock steps back during a transaction, its change can be missed.

**Known limit (HS1): a ticket that moves out of a key's scope.** Its client receives neither a new version nor a tombstone, so its copy keeps the ticket as it was. No ticket changes node in milestone 1.

## What would reopen it

- Tickets that move to another node: a key would need a tombstone for a ticket that left its scope.
- Enough tombstones to slow a sync down or cost storage: a retention period, and the refusal of older cursors.
- Long transactions that often hold syncs back, or writers v2 cannot see: a cursor over transaction ids.
