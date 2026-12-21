# Design brief

The decisions taken before the first line of code, and why. Each one becomes an ADR when its issue lands; until then, this brief is the reference. When an issue is ambiguous, or the milestone runs late, decide from here.

## The problem

Atelio is a fictional Lean shop-floor platform. Its multi-site customers sync their tickets into their BI through the v1 API, a legacy Django service:

- **one token per organisation** sees every site; there is no notion of scope;
- **offset pagination** loses or duplicates rows when a ticket changes during a sync;
- **deleted tickets vanish**, so the customer's warehouse keeps them forever;
- **nothing is versioned**: every release breaks at least one integration.

The figures in the README are fictional and say so.

**One consumer for milestone 1**: the data team of a food-industry group with 40 plants in 2 divisions, syncing tickets incrementally into its BI. Writes from MES or ERP systems, webhooks and third-party integrators come later.

## Metrics

| Metric                                          | Target  |
| :---------------------------------------------- | :------ |
| Integrations broken per release                 | → 0     |
| Share of traffic on v2                          | Up      |
| Time to a new integrator's first successful call | Down    |
| p95 of an incremental sync                      | Tracked |

## The domain

- **Hierarchy**: organisation (the tenant) → division (optional) → site (a plant) → zone (a workshop) → line. A ticket belongs to the lowest level it concerns. Stored as a materialized path or `ltree`, so a scope is a branch.
- **Life of a deviation**, PDCA style: reported → taken on → an action plan holds actions (owner, due date, done or not) → resolved → closed only once its **effectiveness is verified**; if the verification refutes it, the ticket returns to taken on. The effectiveness check is what sets a Lean tool apart from a ticket tracker.
- **Events** expected from the Event Storming: `DeviationReported`, `DeviationTakenOn`, `ActionPlanned`, `ActionDone`, `DeviationResolved`, `EffectivenessVerified`, `EffectivenessRefuted`. The [board](modeling/deviation-lifecycle.md) adds `TicketClosed` and `TicketDeleted`.
- `GLOSSARY.md` settles the words, in English, with the French shop-floor term beside each one (écart, tour de terrain, SQCDP, plan d'action). A deviation is the fact, a ticket is the record that follows it (settled in #1).

## Decisions

| ADR  | Decision | Set aside, and what would reopen it |
| :--- | :------- | :---------------------------------- |
| 0001 | A dedicated repo with each runtime's native tooling: Deno workspace, Django as a uv project | The pnpm/Turborepo template: Deno and Python in it would be accidental complexity |
| 0002 | Authorization by **branch** of the site hierarchy, applied in the SQL query | Per-site access only: too coarse for a division's BI |
| 0003 | **API keys**, hashed, rotatable, revocable, each with a permission and a scope. Authentication (who calls) and authorization (which permission over which branch) are separate functions | OAuth2 client credentials, when third-party integrators or SSO arrive |
| 0004 | Major version in the URL (`/v1`, `/v2`), additive changes without a new version, a written list of breaking changes, `Deprecation` and `Sunset` headers on v1 | Dated versions in a header, Stripe style: a perspective, not now |
| 0005 | An **opaque cursor** over `(updated_at, id)`, `updated_after` to start a sync, **tombstones** for deletions. No lost ticket and never the same version twice, rather than "exactly once" | Offset pagination: the bug to demonstrate |
| 0006 | **Strangler by proxy**: the Deno app is the single entry point, serves `/v2` and proxies `/v1/*` to Django unchanged | Two separate hosts: the migration would need every client to change URL |
| 0007 | Recommended, to confirm in #3: the Django migrations own the schema, as legacy does; Drizzle maps the existing tables | v2 owning the schema: v1 would then depend on its successor |

## Stack

- **v2**: Deno, Hono, Drizzle, PostgreSQL, in a data-oriented style. Fallback if Deno costs too much time: the same code on Node.
- **v1**: Django and DRF, deliberately dated.
- **Hosting, free plans**: Deno Deploy (check its limits on the official page before deploying), Render for Django, Neon for PostgreSQL, one database shared by v1 and v2. Render's free plan sleeps: the first v1 call after a while is slow, and the README says so.
- **Later**: infrastructure as code in Pulumi; OpenTelemetry traces to Honeycomb if milestone 1 has time left.

## Milestone 1

Delivered and deployed in 48 hours. The slices are the issues of the milestone.

- **Docs**: Domain Storytelling of the BI sync, Event Storming of the life of a deviation, `GLOSSARY.md`, ADRs 0001–0007, `docs/how-this-was-built.md`.
- **v1**: `GET /v1/tickets` (offset, global token), `GET /v1/tickets/{id}`.
- **v2**: `GET /v2/tickets` (cursor, `updated_after`, tombstones, scoped), `GET /v2/tickets/{id}` (`ETag`), `/v1/*` proxied.
- **Tests**: v1 contract tests **through the proxy**; v2 e2e scenarios against a real database.
- **Demo**: the deterministic generator, `demo-sync` (v1 loses or duplicates rows, v2 none), a Scalar reference and a v1 → v2 migration guide.
- **Not in milestone 1**: the actions resource, webhooks, writes, OAuth2, Pulumi.

`demo-sync` is the heart of the project. It turns the problem into a reproducible bug: the same sync, the same concurrent writer, the same seed, and v1 reports lost, duplicated and ghost tickets where v2 reports none.

## Plan and cut rule

| Hours  | Work |
| :----- | :--- |
| H0–8   | Modeling, glossary, ADRs (#1, #2) |
| H8–14  | Generator and v1 (#3, #4) |
| H14–36 | v2, in this order: scope → cursor → tombstones → proxy → ETag (#5–#8) |
| H36–42 | Deployment, reference, migration guide (#10) |
| H42–48 | Margin, README, the recorded demo (#9, #11) |

**Checkpoint at H24**: if the v2 list with its scope is not green, cut the ETag (#8), then the tracing (#12). **Never cut** the v1 contract tests or `demo-sync`.

## How the work is done

- One GitHub issue per slice as its spec, one PR per slice to `main`. The history is an artifact in its own right.
- Every ADR justifies its choice on its own terms: what was weighed, what was set aside, what would reopen it.
- `docs/how-this-was-built.md` records the feedback loops (tests, type checks, contract tests, review) and the AI's proposals that were rejected, with the reason.
