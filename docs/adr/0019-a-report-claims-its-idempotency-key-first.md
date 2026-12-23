# ADR 0019: a report claims its idempotency key before its ticket

Status: accepted (2026-12-23).

## Context

An operator reports a deviation from a phone, on the move. A double tap, a retry after a lost answer or a reopened tab sends the same report again, sometimes while the first is still on its way (#34, story 25). A huddle that counts the deviation twice teaches the floor that reporting is noise. `POST /v2/tickets` takes an `Idempotency-Key`, a UUID the app creates with the draft (#42).

## Decision

**In one transaction, the report first claims its key, then inserts its ticket.** The key's row is inserted with `ON CONFLICT DO NOTHING` and the ticket's id, taken from the ticket sequence. A second report under the same key, sent at the same moment, waits on the key's unique index until the first commits, then claims nothing and reads the first's ticket. The ticket is only inserted by the report that claimed the key. This works because Django checks foreign keys at the commit, so the key can name a ticket inserted after it.

- **The answers follow the IETF's draft of the `Idempotency-Key` header**: 201 the first time; 200 with the same ticket for the same key and the same report; 422 for the same key with another report; 400 without a key. The report is compared by its SHA-256, so the key's row never holds the report's text.
- **`reportTicket` takes the request as it came**, the key's header and the body unread, and returns one outcome, from a missing key to a ticket reported. The route maps each outcome to its answer through one lookup table that names them all, as ADR 0012 does for the commands on a ticket.
- **A key is kept 24 hours**, then deleted by the next report. One unique key, not one per member: a UUID is already unique, and a report's node must lie in the member's branch before its key is read.

## Alternatives set aside

- **Check the key, then insert.** Two reports at the same moment would both find no key and both record a ticket: the double tap this is for.
- **Insert the ticket first, and roll back on a conflict of keys.** Correct, but the expected outcome of a retry would be carried by an exception out of the transaction.
- **A key without a ticket until the ticket is inserted**, a nullable column. Every reader of the key would have to handle a ticket that, once committed, is never missing.
- **The app alone preventing a second send**, a button disabled while sending. It cannot cover a retry after a lost answer, or a reopened tab.

## What would reopen it

- A report that must create more than a ticket, such as photos stored elsewhere, which one transaction cannot cover.
- Another kind of write needing idempotency, which would share the table and its purge.
