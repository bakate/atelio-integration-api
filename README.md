# Atelio Integration API

> Portfolio project. "Atelio" is a fictional Lean shop-floor platform; every company, site, ticket and figure here is synthetic.

**The problem.** A food-industry group, 40 sites in 2 divisions, copies its shop-floor tickets into its BI through Atelio's v1 API, and cannot trust the result. v1 pages by offset, latest update first: when someone changes or deletes a ticket during a sync, the rows shift, and tickets are lost or returned twice. Deleted tickets are never mentioned, so they stay in the warehouse as ghost tickets. The single organisation token opens every site, and nothing is versioned: every release breaks at least one integration. The data team repairs its warehouse by hand, and division managers decide from wrong figures.

**The fix.** A v2 API, behind the same address, without breaking a single v1 client: API keys scoped to a branch of the site hierarchy, an incremental sync by opaque cursor with tombstones, explicit versioning and deprecation, and a strangler proxy that keeps serving `/v1` unchanged.

| Metric                                           | Target  | Milestone 1                                                  |
| :----------------------------------------------- | :------ | :----------------------------------------------------------- |
| Integrations broken per release                  | → 0     | The v1 contract tests replay v1's answers through the proxy on every change |
| Lost, duplicated and ghost tickets in a sync     | → 0     | 23, 7 and 10 on v1; 0, 0 and 0 on v2, below                  |
| Share of traffic on v2                           | Up      | 35 % of the calls of the production `demo-sync`: 28 of 80 |
| Time to a new integrator's first successful call | Down    | An interactive reference and a migration guide               |
| p95 of an incremental sync                       | Tracked | 26.9 s for its v2 sync: 28 pages, a writer between them |

**Then the shop floor.** Every morning, a team lead walks their zone's tickets at the board: hundreds of them, most unchanged since yesterday, so what matters that day is lost among the rest. An operator reports a deviation on their phone while walking the line, and a dead zone, a closed tab or a double tap loses the report or records it twice. Resolved tickets wait for an effectiveness verification nobody schedules.

**The app.** Milestone 2 gives Atelio [a mobile-first app for the shop floor](https://atelio-web.bakateba.workers.dev), v2's first client that is not an integration client. The huddle screen shows a team lead only the tickets reported since the last huddle, the stalled ones, those whose verification is due and those deleted, and reduces the rest to a count; from it, they take a ticket on, resolve it and verify it. The report form saves what an operator types at every field, and sends it when the network returns, once, whatever the retries. v2 learns to write tickets for it, and v1's contract tests still replay its answers unchanged.

| Metric                                                          | Target                     | Milestone 2 |
| :-------------------------------------------------------------- | :------------------------- | :---------- |
| Tickets to review at a huddle, out of the zone's (north star)   | Down                       | 14 of the demonstration zone's 314: 4 new, 5 stalled, 3 verifications due and 2 deleted, the other 300 a count. Every one of them before |
| Reports lost or duplicated by a network cut                     | → 0                        | 0 and 0: the end-to-end scenarios send a report out of network and reload the page, lose the answer to one, and double-tap another, and each is one ticket at the next huddle |
| Time from reported to taken on                                  | Down, followed in Honeycomb | 48.7 s for the take-on of a report made in production on 24 December 2026, a single measure: the demonstration has no real team to give a median. Every take-on records it, [in Honeycomb](#tracing) |
| Tickets resolved for more than 7 days without verification      | Down                       | 3 in the demonstration zone, shown at every huddle until verified |
| Share of traffic on v2                                          | Up                         | 99.6 % of the production calls of the day after `demo-sync`: 222 on v2, 1 on v1. The app calls v2 only |

## The demonstration, in 30 seconds

### The shop floor

![An operator reports a deviation in a dead zone, reloads, and the report is recorded when the network returns; their team lead finds it new in the huddle, takes it on, and refutes a due verification](docs/demonstration.gif)

On a phone, an operator reports a deviation out of network: the report waits, survives a reload, and is recorded when the network returns. Their team lead finds it among the tickets new since the last huddle, takes it on, then refutes a verification due, which returns that ticket to taken on.

The recording is the end-to-end scenario itself, [`web/e2e/demonstration.e2e.ts`](web/e2e/demonstration.e2e.ts), on the app and the entry point, from seed 42: `pnpm e2e` runs it with the others, at full speed. `scripts/record-demonstration.sh` plays it alone, slowed down to be followed, films it and draws [`docs/demonstration.gif`](docs/demonstration.gif): the same seed and the same report give the same demonstration. Try it yourself [in production](https://atelio-web.bakateba.workers.dev): pick a member, no sign-in.

### The sync

The same sync of the Dairy division through v1, then through v2. Between pages, a writer changes and deletes tickets: the same writes, from the same seed, both times. Each copy is then compared with the database.

```text
$ deno task demo-sync https://atelio-entry-point.onrender.com
demo-sync: the Dairy division, seed 42, through https://atelio-entry-point.onrender.com
Between pages, a writer moves 30 tickets to their next state and deletes 10.

                              pages  collected  lost  duplicated  ghost
v1, offset, latest first         52       2572    23           7     10
v2, cursor, with tombstones      28       2701     0           0      0

lost: never returned · duplicated: returned twice in the same version
ghost: deleted in Atelio, still in the copy
```

This run went through production, on Render and Neon. The recording is [`docs/demo-sync.cast`](docs/demo-sync.cast): `asciinema play docs/demo-sync.cast`. The run itself took about two minutes, most of it spent on calls to the free plans, and the recording shortens each wait to 2 seconds. To run it yourself, see [below](#the-demonstration-demo-sync).

## Try v2

- **The interactive reference**: [`/v2/reference`](https://atelio-entry-point.onrender.com/v2/reference): authentication, scopes, the cursor, tombstones, every error and the `ETag`, with calls you can send from the page. Its OpenAPI description is at [`/v2/openapi.json`](https://atelio-entry-point.onrender.com/v2/openapi.json).
- **The migration guide**: [`docs/migration-guide.md`](docs/migration-guide.md), each v1 call and its v2 equivalent, and what changes in the warehouse. Every v1 answer links to it.
- **The language and the decisions**: [`GLOSSARY.md`](GLOSSARY.md), and the [ADRs](docs/adr/README.md).
- **How it was built, with AI**: [`docs/how-this-was-built.md`](docs/how-this-was-built.md).

The first call after a while takes about a minute: the free plan stops idle services ([below](#deployment)).

## Architecture

```text
shop-floor app (Vue 3, on Cloudflare Workers)        integration client
   │  /v2/...  Authorization: Member <demo session>     │  /v2/...  Authorization: Bearer <API key>
   │  If-Match, Idempotency-Key, traceparent            │  /v1/...  Authorization: Token <organisation token>
   └──────────────────────────┬─────────────────────────┘
                              ▼
atelio-entry-point (Deno, Hono) ── /v1/..., + Deprecation, Sunset, Link ──▶ atelio-v1 (Django, DRF)
   │  API keys, scope, cursor, tombstones                                      │  offset, latest first
   ▼                                                                           │
PostgreSQL on Neon: one schema, owned by the legacy migrations ◀───────────────┘

the app's errors ──▶ Sentry          the app's spans and the entry point's ──▶ Honeycomb
```

Both services run on Render's free plan (ADR 0009), the app on Cloudflare Workers' (ADR 0015).

- **The app is a client of v2 over HTTP only** (ADR 0013): Cloudflare serves its files, and a preview for every branch; v2 answers its origin and its previews through CORS, and no other (ADR 0015).
- **A member acts through a demo session**, a token the entry point signs, not a sign-in (ADR 0014): their role gives their permissions, and their branch is their scope, applied in the SQL query as an API key's is. Writes are limited, and the data reset every night (ADR 0021).
- **v2 writes by commands** named in the glossary's words, decided by pure functions (ADR 0012): `If-Match` with the ticket's `ETag` keeps a team lead from overwriting a colleague's change (ADR 0018), and an `Idempotency-Key` makes a report sent twice one ticket (ADR 0019).
- **A huddle keeps the cursor it read up to** (ADR 0017): the next one, on any device, starts from it.

- **One entry point** (ADR 0006): v2 serves `/v2` and forwards `/v1` unchanged, so clients migrate call by call, never by host.
- **One database** (ADR 0007): the legacy migrations own the schema; triggers move every update time and keep a tombstone for every deletion, for v1 and v2 alike.
- **The scope is a condition of the SQL query** (ADR 0002), for tombstones as well as tickets.
- **The cursor** is a position over `(updated_at, id)`, and a sync stops at the oldest open transaction, so a change committed late is never left behind it (ADR 0005).

The repo holds five projects, each with its runtime's native tooling (ADR 0001, ADR 0013): `legacy/` (v1), `api/` (v2 and the entry point), `generator/` (the seeded synthetic history), `demo/` (`demo-sync`) and `web/` (the shop-floor app, on Node and pnpm).

## What I deliberately didn't build

### Milestone 2

| Left out | Why | What would trigger it |
| :------- | :-- | :-------------------- |
| **A native app (Capacitor)** | The browser gives the floor what it needs: a phone, a form, the network and IndexedDB for the draft. A store app adds two builds, their reviews and their updates | A need the browser cannot meet, such as a barcode scanner or push notifications, or a fleet of devices that installs store apps only |
| **The service worker** | Once the app is open, a report already survives a dead zone and a reload: the draft and the send queue (ADR 0020). A service worker brings a cache to invalidate at every deploy, and old versions running on phones | Operators who must open the app in a dead zone, not just finish a report there |
| **Photos in a report** | An upload brings storage and its cost to a free plan, and a public demonstration would have to moderate faces and badges in the frame | Team leads who cannot act on a report without seeing it |
| **Sign-in** | A demo session makes the identity explicit and expiring, and keys the rate limits, on a demonstration where anyone may be anyone (ADR 0014) | A first real user: then OIDC, with the organisation's identity provider |
| **Other languages** | Every text already comes from vue-i18n's catalogue: French would be one translated file, not a code change | A first site that works in another language |
| **Routines and forms of checks** | The milestone fixes the huddle and the report. Routines, checklists and their scoring are another part of the domain, with rules of their own | A customer running its shift checks in Atelio, whose failed checks should become tickets |
| **A catalogue of components outside the app** (Storybook, Histoire) | The design system is a few tokens, Reka UI's primitives and seven components of its own, shown in the app itself. A catalogue is a second app to build and deploy | A second app sharing the components, or a designer working on them apart from the screens |
| **Keeping Render awake** | A ping every 14 minutes keeps both services up all month, 1,488 hours, about twice the 750 of Render's free plan. The app says instead that the shop floor is waking up, with honest progress | A paid plan, or visitors who leave during the wake-up |

### Milestone 1

| Left out | Why | What would trigger it |
| :------- | :-- | :-------------------- |
| **The actions resource** | Milestone 1 fixes the BI sync of tickets. Actions would add a second resource to sync, and their owners and due dates to model, for a problem nobody reported | A customer syncing action plans, not just tickets |
| **Webhooks** | An incremental sync with a cursor is enough for a BI that loads on a schedule, and is far simpler to operate: no delivery, retry or signature to maintain | An integration client that must react within seconds, such as an alerting tool |
| **Writes** | Writing through the API brings the domain rules into v2, and with them a core behind ports (ADR 0008). Reading was the problem | An integration that has to change a ticket's state, or report one from another system |
| **OAuth2 client credentials** | API keys, hashed, scoped, rotatable and revocable, serve a customer's own systems (ADR 0003) | Third-party integrators acting for several customers, or SSO |
| **Pulumi, or any infrastructure as code** | `render.yaml` already declares both services; the rest is one Neon project and a few secrets, set once. The Render provider cannot update a free service (ADR 0009) | More to wire than two services and a database, such as the dashboards and alerts of the tracing |
| **The tracing** (#12) | The spec cuts it first when time runs short: v2 had to keep its promise before being measured | Measuring the share of traffic on v2, to decide when v1 can stop, and the p95 of a sync |

The `ETag` of a single ticket, the other candidate for the cut, was built.

## Status

Milestone 1 is done: v2 syncs tickets without losing, duplicating or keeping a deleted one, and v1 is unbroken. Milestone 2 is done: [the app](https://atelio-web.bakateba.workers.dev) runs the huddle and never loses a report, through v2's writes, and v1 is still unbroken. See the [milestone's issues](../../milestone/2).

## Local development

You need [Deno](https://docs.deno.com/runtime/getting_started/installation/) 2.9 or later, [uv](https://docs.astral.sh/uv/getting-started/installation/) and Docker; for the app, Node 24 and pnpm.

**The whole stack in one command**, on `app` seeded with seed 42, **replacing every node, ticket, member and API key in it**:

```bash
scripts/run-locally.sh           # starts v1, the entry point and the app, checks them, keeps them running
scripts/run-locally.sh --check   # the same checks, then stops: exits 1 if one fails
```

It checks v1 through the proxy, the reference, the members to pick from, a demo session, the app's origin and the app, then runs `demo-sync`. The app is then at http://localhost:5173. The steps below do the same by hand.

```bash
docker compose up -d --wait   # PostgreSQL on localhost:5433, databases app and app_test

cd legacy
uv sync
uv run python manage.py migrate   # the legacy migrations own the schema (ADR 0007)
uv run ruff format --check && uv run ruff check && uv run pytest   # also migrates app_test
cd ..

deno task verify              # api/, demo/, generator/ and lint/: format, lint, types, tests
```

Run `pytest` before `deno task verify` after pulling a new migration: the Deno tests need `app_test` migrated.

To fill `app` with the synthetic history, **replacing every node and ticket in it, and removing every API key**:

```bash
cd generator
deno task load                # the same rows each time; another seed: deno task load 7
```

The rows are the same, but placed on the day you load them: every time moves by whole days, so that the zones' last huddle ended yesterday at 08:30 UTC, and the demonstration zone's huddle has 14 tickets to review among 300.

Then serve v1 on that history, on the port the entry point forwards to:

```bash
cd legacy
export DJANGO_DEBUG=1 DJANGO_SECRET_KEY=local
export ORGANISATION_TOKENS=1=local-token   # <organisation id>=<token>, separated by commas
uv run python manage.py runserver 8001
```

The responses v1 clients rely on are recorded in [`legacy/tests/contract/v1-tickets.json`](legacy/tests/contract/v1-tickets.json), with the rows they were recorded from. `deno task test` replays them through the entry point, against the real v1.

In another terminal, to sync the tickets of a division on v2, issue an API key scoped to its node (2 is the Dairy division) and start the API. It is the single entry point: it serves v2 and forwards `/v1` to the legacy service (ADR 0006), at `V1_URL` or `http://127.0.0.1:8001`:

```bash
cd api
deno task keys issue --client "Dairy BI" --scope 2 --permission tickets:read   # shows the key, once
deno task dev

curl -H "Authorization: Bearer <API key>" http://localhost:8000/v2/tickets
curl -i -H 'Authorization: Token local-token' 'http://localhost:8000/v1/tickets?offset=0&limit=2'
```

The interactive reference is at http://localhost:8000/v2/reference.

### The shop-floor app

`web/` is a Vue 3 app in strict TypeScript, built by Vite (ADR 0013). You also need [Node](https://nodejs.org) 24 or later and [pnpm](https://pnpm.io/installation). With the entry point running as above, on port 8000:

```bash
cd web
pnpm install
pnpm dev                      # http://localhost:5173, which v2 allows by default
pnpm verify                   # format, lint, types, component scenarios
pnpm exec playwright install chromium   # once
pnpm e2e                      # the app through a real entry point on app_test, checked with axe
../scripts/record-demonstration.sh   # the demonstration scenario alone, drawn as docs/demonstration.gif by ffmpeg
```

`pnpm e2e` starts its own entry point on `app_test` and the built app, unless one already listens on port 8000 or 5173. The app calls the entry point at `VITE_ENTRY_POINT_URL`, `http://localhost:8000` by default; v2 answers the origin in `APP_ORIGIN`, `http://localhost:5173` by default, and its previews, `<preview>-` before its host (ADR 0015).

Each page returns the tickets and tombstones changed since the previous one, oldest change first, with a `next_cursor`. Send it back as `?cursor=<next_cursor>` while `has_more` is true, then keep it: the next sync starts from it. `?updated_after=2026-12-01T00:00:00Z` starts a sync from a date instead of the beginning (ADR 0005).

To read one ticket, use its `id`. Send the `ETag` of the response back in `If-None-Match`: the answer is 304, without a body, while the ticket has not changed. A deleted ticket answers 410 with its tombstone; one outside the key's scope answers 404, as if it did not exist.

```bash
curl -i -H "Authorization: Bearer <API key>" http://localhost:8000/v2/tickets/<id>
```

Every v1 answer says that v1 is deprecated and until when it is served (ADR 0004). When v1 does not answer, the entry point does: 502 if it is down, 504 after 90 seconds.

`deno task keys rotate <key id>` replaces a key, keeping its permissions and scope; `deno task keys revoke <key id>` stops it for good (ADR 0003).

## The demonstration: `demo-sync`

With v1 and the entry point running as above, `demo-sync` syncs the Dairy division through v1, then through v2. Between the first pages of each sync, a writer takes on, resolves or closes tickets and deletes recent ones: the same writes, from the same seed, both times. It then compares what each sync collected with the database. It **replaces every node, ticket and API key of the database it writes to**, which must be the entry point's, and leaves the seeded history there when it ends:

```bash
cd demo
ORGANISATION_TOKEN=local-token deno task demo-sync http://localhost:8000      # seed 42; another: ... 7
```

```text
                              pages  collected  lost  duplicated  ghost
v1, offset, latest first         52       2572    23           7     10
v2, cursor, with tombstones      28       2701     0           0      0
```

To run it against production instead, with the entry point and v1 deployed as [below](#deployment), wake both services first: a sleeping v1 makes the entry point answer 504 after 90 seconds, and `demo-sync` would stop. Repeat the call until it answers 200:

```bash
export DATABASE_URL='<Neon primary, direct>'
curl -s -o /dev/null -w '%{http_code}\n' -H 'Authorization: Token <token>' 'https://atelio-entry-point.onrender.com/v1/tickets?limit=1'
cd demo
ORGANISATION_TOKEN='<token>' deno task demo-sync https://atelio-entry-point.onrender.com
```

Its first line names the database it writes to: check that it reads `Writing to the database neondb on <your Neon host>, from DATABASE_URL.` A line that ends `the local default, because DATABASE_URL is not set.` means the export did not reach the command.

When it ends, even on a failure, `demo-sync` loads the seeded history again: the writer's changes are gone, and so is every API key. On production, run the nightly reset, step 5 of the [deployment](#deployment), afterwards, `gh workflow run reset-demonstration.yml`, which issues the keys production needs again. It syncs milestone 1's tickets only, without those added to calibrate the demonstration zone's huddle, so that its counts stay those of milestone 1. The history it leaves is placed on today, as `deno task load` places it.

A ticket is **lost** when the sync never returned it, **duplicated** when it returned the same version twice (a newer version is not a duplicate), and a **ghost** when it was deleted but the copy still holds it. The same seed gives the same counts; the command fails if v2 counts any.

`app_test` is created with the volume, on the first start. To start again from empty databases: `docker compose down -v`.

## Deployment

Free plans only: PostgreSQL on [Neon](https://neon.com), and both the entry point and v1 on [Render](https://render.com) (ADR 0009), and the app on [Cloudflare Workers](https://workers.cloudflare.com) (ADR 0015). Deploy them in this order.

**1. Neon.** Create a project, and copy the connection string of its **primary** (never a read replica) with the project's owner role. Use this one role for v1, v2 and the generator. v2 can only hold a sync back for the transactions it can see, and PostgreSQL hides those of other roles (ADR 0005). At startup v2 checks this, and refuses to start on a read replica or beside a role that writes tickets where it cannot see. If v2 must use its own role, run `GRANT pg_read_all_stats TO <v2 role>` first. Every role created in Neon's console can write every table, so another one, even unused, also stops v2: its error names the role.

Take the **direct** connection: turn off *Connection pooling* in Neon's *Connect* dialog, so that the host has no `-pooler`. v1's build runs the migrations, which Neon advises against through its pooler, and two small services need nowhere near the connections a pooler exists for. A direct connection also keeps the sync's guarantee where ADR 0005 reasons about it, on PostgreSQL's own sessions, without a pooler between v2 and the transactions it reads in `pg_stat_activity`.

**2. Render.** *New → Blueprint* on this repository. [`render.yaml`](render.yaml) creates two web services: `atelio-v1`, whose build applies the legacy migrations to Neon (ADR 0007), and `atelio-entry-point`, built from [`api/Dockerfile`](api/Dockerfile). Render asks for the secrets below.

| Secret | Service | Value |
| :----- | :------ | :---- |
| `DATABASE_URL` | Both | The Neon primary's direct connection string, without `-pooler`, with the same role on both |
| `V1_URL` | `atelio-entry-point` | The v1 service's public URL, such as `https://atelio-v1.onrender.com` |
| `DJANGO_ALLOWED_HOSTS` | `atelio-v1` | The v1 service's host name, such as `atelio-v1.onrender.com` |
| `ORGANISATION_TOKENS` | `atelio-v1` | `<organisation id>=<token>`, such as `1=<a long random token>` |
| `DJANGO_SECRET_KEY` | `atelio-v1` | Generated by the Blueprint |
| `APP_ORIGIN` | `atelio-entry-point` | The app's origin on Cloudflare Workers, `https://atelio-web.<account>.workers.dev`: v2 answers it and its previews through CORS, and no other origin |
| `DEMO_SESSION_SECRET` | `atelio-entry-point` | Generated by the Blueprint: signs the demo sessions (ADR 0014). Without it, each start signs with a new random key |
| `HONEYCOMB_API_KEY` | `atelio-entry-point` | Optional: a Honeycomb ingest key. Without it, nothing is traced |

**3. The synthetic history**, from your machine, with the fixed seed. It replaces every node and ticket, and removes every API key, so issue the keys afterwards:

```bash
export DATABASE_URL='<Neon primary, direct>'
(cd generator && deno task load)
(cd api && deno task keys issue --client "Dairy BI" --scope 2 --permission tickets:read)
```

Each command first names the database it writes to. Before going on, check that both lines read `Writing to the database neondb on <your Neon host>, from DATABASE_URL.`: a key written to the local database instead is one production refuses. A line that ends `the local default, because DATABASE_URL is not set.` means the export did not reach the command; export it and run both again.

Then check both versions through the entry point:

```bash
curl -H "Authorization: Bearer <API key>" https://atelio-entry-point.onrender.com/v2/tickets
curl -i -H 'Authorization: Token <token>' 'https://atelio-entry-point.onrender.com/v1/tickets?offset=0&limit=2'
```

**4. The app, on Cloudflare Workers** (ADR 0015). *Workers & Pages → Create → Import a repository* on this repository, then:

| Setting | Value |
| :------ | :---- |
| Project name | `atelio-web`, the `name` in [`web/wrangler.jsonc`](web/wrangler.jsonc) |
| Build command | `pnpm build` |
| Deploy command | `npx wrangler deploy` |
| Preview command | `npx wrangler preview`, with *Enable Preview builds* on |
| Path, under *Advanced settings* | `web` |
| Build variable | `VITE_ENTRY_POINT_URL=https://atelio-entry-point.onrender.com`, read by Vite at build time |
| Build variable, optional | `VITE_SENTRY_DSN`, the DSN of a Sentry project on its free plan: the app reports its errors there, with the commit as their release, and `production` or `preview` as their environment, from the branch. Without it, Sentry is not loaded |
| Build variable, optional | `VITE_HONEYCOMB_API_KEY`, an ingest key of the entry point's Honeycomb environment: the app traces its calls to v2 there. Without it, nothing is traced. In the EU region, also `VITE_HONEYCOMB_ENDPOINT=https://api.eu1.honeycomb.io` |

Cloudflare reads the Node version from `web/.node-version` and pnpm from `web/package.json`. In the Worker's *Settings → Build*, set the build watch paths to `web/*`. Every other branch then gets a preview at `<preview>-atelio-web.<account>.workers.dev`. Set `APP_ORIGIN` on the entry point to the Worker's production origin, `https://atelio-web.<account>.workers.dev`.

On opening, the app calls v2. While Render wakes the entry point up, it says so after 3 seconds and shows the time waited against the usual minute; after 2 minutes, or on a failed call, it says so and offers to try again.

**5. The nightly reset.** Anyone may write on the demonstration, so every night at 03:00 UTC, the time the member picker shows, [`reset-demonstration.yml`](.github/workflows/reset-demonstration.yml) returns it to its seed (ADR 0021). It runs `deno task reset` in `generator/`: the seed's history, placed on that day, replaces every node, ticket, member, huddle and API key. It then issues again each API key production needs, listed in `PRODUCTION_API_KEYS` in [`generator/src/reset-demonstration.ts`](generator/src/reset-demonstration.ts), with the same key, so integration clients keep theirs. Last, it checks that v2 answers with that key and v1 with its token, through the entry point. A failed reset fails the workflow, and opens an issue titled *The nightly reset of the demonstration failed*, or comments the one already open. In the repository's *Settings → Secrets and variables → Actions*:

| Name | Kind | Value |
| :--- | :--- | :---- |
| `DATABASE_URL` | Secret | The Neon primary's direct connection string, as on Render |
| `DAIRY_BI_API_KEY` | Secret | The key `deno task keys issue` showed in step 3 |
| `ORGANISATION_TOKEN` | Secret | The v1 token of `ORGANISATION_TOKENS`, after its `=` |
| `ENTRY_POINT_URL` | Variable | `https://atelio-entry-point.onrender.com` |

Then run it once, `gh workflow run reset-demonstration.yml`, and follow it with `gh run watch`.

GitHub disables a scheduled workflow after 60 days without activity in the repository, and a disabled one fails nothing and opens no issue: after a quiet spell, check *Actions → Reset the demonstration*, and enable it again.

**Writes are limited, reads are not.** Every `POST` of v2, opening a demo session included, counts: 20 a minute per demo session, 60 per address, the first of `X-Forwarded-For`, and 300 for the whole demonstration, which holds even when a client lies about its address (ADR 0021). Beyond one of them a write answers 429 with `Retry-After`, the seconds until the limit accepts one again, and does nothing. The counters live in the entry point's memory: a restart forgets them.

**The first call after a while is slow.** Render's free plan stops a service after 15 minutes without traffic, and takes about a minute to start it again. A call then waits for the entry point to start, which wakes v1 at once, so that a v1 call waits for both starts at the same time rather than one after the other. The entry point waits up to 90 seconds for v1, then answers 504: send the same call again. Neon also suspends its compute after 5 minutes without a query, and wakes it on the next one.

The free plans, checked on 2026-12-22: Render, 750 instance hours a month for the whole workspace, which a stopped service does not use, and 512 MB per service; Neon, 1 GB of storage and 100 compute hours a month per project.

## Tracing

With `HONEYCOMB_API_KEY` set, the entry point sends a trace of each request to Honeycomb, in the `atelio-entry-point` dataset (ADR 0011). Each holds its API version (`atelio.api_version`), its route (`http.route`), its status (`http.response.status_code`) and, on v2, the integration client of its API key (`atelio.integration_client`), never the key. A call proxied to v1 is a span of the same trace, and so is the PostgreSQL work of each ticket write (`db.system.name = postgresql`). For an account in Honeycomb's EU region, also set `OTEL_EXPORTER_OTLP_ENDPOINT=https://api.eu1.honeycomb.io`.

With `VITE_HONEYCOMB_API_KEY` set in the same environment, the app opens a span for each call to v2, in the `atelio-web` dataset, and sends it as `traceparent`: v2 continues that trace, so a report is one trace from the operator's tap to PostgreSQL (ADR 0022). The app's span holds the method, the URL and the status, never what a member typed.

The metrics, as Honeycomb queries:

| Metric | Query |
| :----- | :---- |
| Share of traffic on v2 | Calculated field `v2_share`: `IF(EQUALS($atelio.api_version, "v2"), 1, 0)`. Visualize `AVG(v2_share)`, where `atelio.api_version` exists |
| p95 of an incremental sync | Visualize `P95(atelio.sync.duration_ms)`, where `http.route = /v2/tickets`. Only the last page of a sync records it, timed from the first page |
| Time from reported to taken on | Visualize `P50(atelio.ticket.reported_to_taken_on_ms)` and `P95(atelio.ticket.reported_to_taken_on_ms)`, where `http.route = /v2/tickets/:id/take-on`. Only a take-on carried out records it, from the ticket's report to its take-on |

Milestone 1's two figures, at the top, come from the production `demo-sync` of 23 December 2026. Those queries on that run, with the calls counted by API version:

![Share of traffic on v2: 0.35](docs/honeycomb/share-of-traffic-on-v2.png)
![p95 of an incremental sync: 26,895 ms](docs/honeycomb/p95-of-an-incremental-sync.png)
![Calls by API version: 52 on v1, 28 on v2](docs/honeycomb/calls-by-api-version.png)

Milestone 2's two figures come from production too. The time from reported to taken on is that of a report made in the app on 24 December 2026, then taken on in its zone's huddle. The share of traffic on v2 counts every call to the entry point from 23 December 15:07 to 24 December 15:07 UTC, the day after that `demo-sync`:

![Time from reported to taken on: one take-on, 48,696 ms](docs/honeycomb/time-from-reported-to-taken-on.png)
![Share of traffic on v2: 0.99552](docs/honeycomb/share-of-traffic-on-v2-milestone-2.png)
![Calls by API version: 222 on v2, 1 on v1](docs/honeycomb/calls-by-api-version-milestone-2.png)

To trace a local run, start the entry point with `HONEYCOMB_API_KEY=<key> api/serve.sh` instead of `deno task dev`, and the app with `VITE_HONEYCOMB_API_KEY=<key> pnpm dev`.
