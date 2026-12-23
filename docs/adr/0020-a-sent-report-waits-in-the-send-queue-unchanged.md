# ADR 0020: a sent report waits in the send queue, unchanged, never in the form

Status: accepted (2026-12-23).

## Context

An operator reports from a phone, in places the network does not reach. What they type must survive a closed tab and a dead zone, and a report sent without network must go when the network returns, once (#43). A send that fails without an answer may still have been recorded: only the answer was lost. v2 answers 422 to the same idempotency key with another report (ADR 0019).

## Decision

**A report whose send fails leaves the form for the send queue, and never changes again.** The form starts a new draft at once, so the operator can report the next deviation from the same dead zone. The queue sends each waiting report again, with its body and its key, when the network returns (the browser's `online` event) and otherwise after 1, 2, 4… seconds, up to 30.

- **The first send stays in the form**, as in #42: a double tap sends the same report twice, and v2 records it once. What is typed while it is on its way is another report, and gets a key of its own.
- **Each member's draft and send queue are kept in IndexedDB at every field**, through `idb-keyval`, and read back through a Zod schema. A draft kept while its send was on its way joins the queue when the app reopens: it may have been recorded, and its key makes sending it again safe.
- **A refused report returns to the form with its error**, but only once the form holds no draft being written, so correcting one report never loses another. An ended demo session is a refusal too: sending again before the member is picked again could only be refused.
- **What decides each state is pure functions** (`send-queue.ts`); the composable only sends, keeps and schedules.

## Alternatives set aside

- **The failed report stays in the form, editable.** Edited after a send whose answer was lost, it would either be refused as another report under the same key, or, under a new key, recorded twice.
- **The failed report stays in the form, locked until recorded.** Correct, but the operator could not report a second deviation before the network returns.
- **A service worker and Background Sync.** It would send with the tab closed, but opening the app offline is out of the milestone's scope, and Background Sync is missing from Firefox and Safari.
- **`localStorage`.** Synchronous and simpler, but it holds strings only and blocks the page on every keystroke.

## What would reopen it

- Opening the app offline, which brings a service worker that could own the queue.
- Photos in a report, which would make each queued report too large for one IndexedDB value per member.
