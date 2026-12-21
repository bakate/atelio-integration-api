# ADR 0006: strangler by proxy, with the v2 app as the single entry point

Status: accepted (2026-12-21)

## Context

v1 has clients whose jobs run every night, and v2 has none. v2 has to take over without a day on which everyone changes at once, and without touching the legacy service more than needed.

## Decision

**The v2 app is the only entry point.** It serves `/v2` itself and forwards everything under `/v1` to the Django service. Clients know one host, before, during and after the migration.

**A call reaches v1 as it came, and its answer returns as v1 gave it**: same method, path, query, headers and body, then same status, headers and body. Redirections are returned, not followed. The entry point adds only the deprecation headers (ADR 0004). It does not look at the organisation token: v1 still decides who may read.

What a proxy has to change, and a v1 client cannot see:

- `Host` names the v1 service, which its hosting needs to route the call;
- the headers that describe one connection, such as `Connection` or `Transfer-Encoding`, stop at each one;
- compression is settled between the proxy and v1. The client receives the answer uncompressed;
- a call that says no `Accept`, `Accept-Language` or `User-Agent` reaches v1 with neutral ones.

Two calls cannot be forwarded, because `fetch` refuses them: the body of a `GET` is dropped, and a `TRACE` gets a 502. v1 has no use for either.

**A silent v1 gives a readable error, never a hang**, as problem details (RFC 9457):

- 502 when v1 cannot be reached, or cuts its answer short;
- 504 when it has not answered in full after 90 seconds. Render's free plan puts v1 to sleep and takes about a minute to wake it: a shorter wait would refuse the first call of each nightly job, where a longer one only makes it slow.

To hold that promise, the proxy reads the whole answer before it sends the first byte. Otherwise, a v1 that stops halfway would already have been announced as a 200.

**The v1 contract tests run through the proxy.** They replay the calls recorded from v1 before it had one (`legacy/tests/contract/v1-tickets.json`), against the real Django service, on every pull request.

## Alternatives set aside

- **Two hosts, one per version.** No proxy to run, but every client would have to change its URL to migrate, and v1 could not be moved or retired without them noticing.
- **Rewriting v1 inside the v2 app.** One service less, but every quirk of v1 would have to be reproduced, with no gain for a version that is ending. The proxy leaves that open, one endpoint at a time.
- **A gateway such as nginx or Cloudflare.** Made for this, but one more thing to deploy and configure on free plans, for a single rule.

## Consequences

- v1 depends on the entry point: if the v2 app is down, so is v1.
- Each v1 call takes one more network hop, and its body is held in memory. Its pages stop at 200 tickets, so that stays small.
- v1 sees the address of the entry point, not the client's. Nothing in v1 uses it.
- The v1 service stays reachable at its own address, for whoever knows it. Its organisation token still protects it.
- The Deno tests need uv, to run the legacy service. They already needed its migrations (ADR 0007).

## What would reopen it

- An endpoint of v1 that has to answer large files or streams: it could not be read in full first.
- Hosting that lets v1 stay awake: the wait can then come down to a few seconds.
- The sunset of v1 (ADR 0004): the proxy goes, and `/v1` answers 410.
