# ADR 0021: writes limited in the entry point's memory, and the demonstration reset every night

Status: accepted (2026-12-23).

## Context

Anyone may open a demo session and write on the production demonstration (ADR 0014). A script could flood Neon's free gigabyte, or a visitor could leave the shop floor in a state the next one cannot follow (#34, stories 34 and 35). Reads harm nobody, and a huddle reads a lot. The entry point runs as a single instance on Render's free plan, and every plan used must stay free.

## Decision

**Every `POST` of v2 is a write, counted per demo session, per address and for the whole demonstration over a fixed window; reads are not counted.** The limits, 20 writes a minute per session, 60 per address and 300 for the demonstration, are written once, in `write-limits.ts`. A write beyond one answers 429, a problem, with the seconds left in `Retry-After`, and does nothing. Every counter is checked before any is counted, so a write one limit refuses costs nothing on the others.

- **Opening a demo session is a write.** Otherwise a script would open a new session whenever its own was full. The address limit bounds how many it can open.
- **The session is its token, as sent.** The limiter does not verify the token, which would cost a query per write. A token that is not signed gets its own counter and a 401, and the other limits still bound how many tokens a client can make up. A refused write creates no counter.
- **The address is the first entry of `X-Forwarded-For`**, which Render's proxy puts first. Without that header, the address is the connection's. A client can put any address first, so the demonstration's own limit bounds every write whatever the address says: a flood then locks the demonstration's writes for a minute, but never fills the database.
- **The counters are in the entry point's memory.** There is one instance, and a restart that forgets them only lifts the limits for a minute. Windows that have ended are forgotten at most a minute after they end.

**A scheduled GitHub Actions workflow resets production every night at 03:00 UTC**, the time the member picker shows. `deno task reset` loads the seed's history, placed on that day. It then issues again each API key production needs, listed in `PRODUCTION_API_KEYS`, **with the same key**, read from a secret of the workflow, in the same transaction: a reset that fails leaves the data and the keys as they were. Integration clients keep their key across resets, and the workflow then checks that v2 answers with that key and v1 with its token. A failed reset fails the workflow, and opens an issue, or comments the one already open.

## Alternatives set aside

- **A shared store for the counters**, such as Redis. It is free only on plans that suspend, and it would make every write wait for another service. Reopened by a second instance of the entry point.
- **Limiting at Cloudflare or Render.** Render's free plan has no rate limits, and the entry point is not behind a Cloudflare zone of our own.
- **Verifying the session before counting.** It costs a member query per write. The address and demonstration limits already bound made-up tokens.
- **New random keys every night.** Each integration client would need its key again every morning, and the workflow could not check v2 with a key it never knew.
- **Keeping the key rows through the reset.** The load replaces every node, and a key's scope is a node. Issuing the keys again from the seed's ids says which keys production needs.

## What would reopen it

- A second instance of the entry point, or a store that keeps the counters through a restart.
- A client that lies about its address often enough to keep the demonstration's writes locked. Then trust the entry Render's proxy appends to `X-Forwarded-For`, once Render documents it.
- A real organisation's data, which a nightly reset must never touch.
