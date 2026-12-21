# ADR 0004: the major version in the URL, a written list of breaking changes, a dated end for v1

Status: accepted (2026-12-21)

## Context

v1 is not versioned in any way a customer can rely on: every release may break a sync, and nobody has said what "break" means. v2 has to say it, or it will repeat the problem. And v1 clients have to learn that v1 will end, and when, without anyone having to write to each of them.

## Decision

**The major version is in the URL**: `/v1`, `/v2`. An additive change ships in the current version. Only a breaking change needs a new one, served beside the previous one.

### What we call a breaking change

For a call that worked before:

- removing or renaming an endpoint, a parameter or a field of an answer;
- changing the type, the format or the meaning of a field, or letting it be null when it never was;
- making a parameter required, or refusing a value that was accepted;
- changing a default, such as the size of a page, or the order of a list;
- changing the status of an answer, or the format of an error;
- asking for another credential, or for one more permission;
- refusing a cursor that was given out and that the documentation says is still valid;
- weakening the promise of the incremental sync: no lost ticket, never the same ticket version twice.

### What we do not

- a new endpoint, optional parameter, field or header;
- a new permission, asked only by what is new;
- the text of an error's `title` and `detail`, written for people: a client relies on the `status`;
- the order of the fields in an object, and the inside of a cursor, which is opaque;
- a fix that makes an answer what the documentation already said.

An integration client must therefore ignore a field it does not know. A new value in a closed list, such as a ticket's state, is a breaking change: a BI that maps the four states would file the fifth nowhere.

### The end of v1

v1 is frozen: no new feature. Every answer under `/v1` carries, including errors:

| Header | Value | Standard |
| :----- | :---- | :------- |
| `Deprecation` | `@1798761600`, 1 January 2027 | RFC 9745 |
| `Sunset` | `Sat, 01 Jan 2028 00:00:00 GMT` | RFC 8594 |
| `Link` | the migration guide, with `rel="deprecation"` | RFC 9745 |

That leaves clients a year. The sunset is the earliest date v1 may stop, not the date it will: the share of traffic on v2 decides, and the date can only move later.

## Alternatives set aside

- **Dated versions in a header**, as Stripe does. Each client moves at its own pace, but the server carries a transformation for every date ever released. Worth it for many small breaking changes; there are none yet.
- **The version in a media type** (`Accept: application/vnd.atelio.v2+json`). Harder to see in a log, to try with `curl` and to route in the proxy (ADR 0006).
- **An email to each customer only.** It reaches the person who signed, not the team that runs the job. The headers reach the job itself.

## Consequences

- Two versions have to be served while clients migrate.
- The headers are an addition, so v1's contract still holds.
- Nobody is warned by a header they do not read: the tracing of #12 is what tells who still calls v1.
- The link leads nowhere until the migration guide is written (#11), which comes before the deprecation date.

## What would reopen it

- A second breaking change within a year of v2: dated versions would then cost less than a v3.
- Clients that still depend on v1 as the sunset comes closer: the date moves.
