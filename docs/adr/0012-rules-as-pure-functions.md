# ADR 0012: the rules of a ticket's life as pure functions, still no ports

Status: accepted (2026-12-23). Supersedes [ADR 0008](0008-no-ports-while-v2-only-reads.md).

## Context

ADR 0008 kept v2 without ports while it only read tickets, and named writes through the API as what would reopen it. Milestone 2 writes: a member reports a ticket, takes it on, resolves it, and records its effectiveness verification (#34). v2 now holds rules of its own:

- a ticket's life, from state and command to the next state:

  | From | Command | To |
  | :-- | :-- | :-- |
  | reported | take on | taken on |
  | taken on | resolve | resolved |
  | resolved | verify, verified | closed |
  | resolved | verify, refuted | taken on |

- taking a ticket on makes the member who took it on its owner;
- a command the current state does not allow changes nothing.

v1 only reads, so v2 is the only API that applies these rules; `demo-sync`'s writer still changes tickets in the database directly, as a concurrent writer (ADR 0007). The scope, the update times and the tombstones stay where ADR 0002 and ADR 0007 put them, in PostgreSQL.

## Decision

**The rules leave the queries for pure functions, and v2 still has no ports.**

**One command module, `ticket-commands.ts`, carries out every command on an existing ticket**: take on, resolve and the effectiveness verification. Its interface is one function, which takes the member's scope, the member, the ticket, the version from `If-Match` and the command, and returns one outcome the caller must narrow:

| Outcome | Answer |
| :------ | :----- |
| applied, with the ticket in its new version | 200 |
| not allowed from the ticket's current state | 409 |
| changed since the version sent, with its current version | 412 |
| deleted, with its tombstone | 410 |
| not found in the scope | 404 |

The routes only map the outcome to its answer, through one lookup table that names every outcome. Behind the interface:

- **A transition table**, a typed lookup from state and command to the next state, written once.
- **A decision without I/O**: a function that takes a ticket, a command and the member, and returns what to change, or that the command is not allowed. It reads no database, no clock and no request.
- **One read, then one conditional write through Drizzle**: the read gives the decision its ticket, and tells not found, deleted and changed since apart; the `UPDATE`'s conditions are the ticket, the scope and the version read, so a change committed between the two never gets overwritten. When it changes no row, a second read says what happened. The version is the ticket's update time (ADR 0018).

The table and the decision stay private to the module: they are where the rules can be read and changed, without Drizzle or Hono, but no route calls them. The queries stay where the coupling to PostgreSQL can be seen, as ADR 0008 listed it.

## Alternatives set aside

- **A hexagonal architecture**, a port for the store of tickets in front of the decision. The decision is already free of I/O without one, and the port would still have a single adapter.
- **The rules in PostgreSQL**, as a constraint or a trigger on the state. Both APIs would share them, but v1 does not write, and a refused command would surface as a database error to translate back into a 409.
- **The rules inside each command's query.** Fewer functions, but the transition table would be written once per command, the third reason ADR 0008 gave to reopen it.
- **Each route carrying out the decision**: load, decide, write, answer. Three routes would repeat the same steps, and each would have its own chance to forget the version or the scope.
- **The version checked after a read**, before the write. A writer committing between the two would be overwritten: `demo-sync`'s writer does exactly that.

## Consequences

- The scenarios still go through HTTP, where every rule can be reached (#34). The transition table and the decision could be tested without the database, and get tests of their own only for a rule HTTP cannot reach.
- A new outcome cannot reach a route without an answer: the lookup table is checked against the outcomes by the compiler.
- The check of permission stays in `authorize`, before the command: the module takes a scope only `authorize` makes (ADR 0002).
- Reporting a ticket is not a command on an existing ticket, and stays out of this module: it has no version, and an idempotency key instead.
- ADR 0008's table of what depends on each technology still holds, with `ticket-commands.ts` added to the modules that query.

## What would reopen it

- A second storage technology for tickets, or another service, such as a worker, that must apply the same rules: then the store becomes a port, and the decision its core.
- A rule that needs I/O to decide, such as one reading other tickets: the decision would need its inputs loaded first, or a port.
