# Atelio Integration API

> Portfolio project. "Atelio" is a fictional Lean shop-floor platform; every company, site and figure here is synthetic.

Atelio's multi-site customers sync their tickets into their BI through the v1 API, a legacy Django service. Its single token sees every site, its offset pagination loses or duplicates rows when a ticket changes during a sync, and nothing is versioned: every release breaks at least one integration.

The v2 API fixes this without breaking v1 clients: API keys scoped to a branch of the site hierarchy, incremental sync with an opaque cursor and tombstones, explicit versioning and deprecation, and a strangler proxy that keeps serving `/v1` unchanged.

| Metric                                          | Target     |
| :---------------------------------------------- | :--------- |
| Integrations broken per release                 | → 0        |
| Share of traffic on v2                          | Up         |
| Time to a new integrator's first successful call | Down       |
| p95 of an incremental sync                      | Tracked    |

## Status

Milestone 1 in progress: see the [milestone's issues](../../milestone/1).

## Local development

You need [Deno](https://docs.deno.com/runtime/getting_started/installation/) 2.9 or later, [uv](https://docs.astral.sh/uv/getting-started/installation/) and Docker.

```bash
docker compose up -d --wait   # PostgreSQL on localhost:5433, databases app and app_test

cd legacy
uv sync
uv run python manage.py migrate   # the legacy migrations own the schema (ADR 0007)
uv run ruff format --check && uv run ruff check && uv run pytest   # also migrates app_test
cd ..

deno task verify              # api/ and generator/: format, lint, types, tests
```

Run `pytest` before `deno task verify` after pulling a new migration: the Deno tests need `app_test` migrated.

To fill `app` with the synthetic history, **replacing every node and ticket in it, and removing every API key**:

```bash
cd generator
deno task load                # the same rows each time; another seed: deno task load 7
```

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

Each page returns the tickets and tombstones changed since the previous one, oldest change first, with a `next_cursor`. Send it back as `?cursor=<next_cursor>` while `has_more` is true, then keep it: the next sync starts from it. `?updated_after=2026-12-01T00:00:00Z` starts a sync from a date instead of the beginning (ADR 0005).

To read one ticket, use its `id`. Send the `ETag` of the response back in `If-None-Match`: the answer is 304, without a body, while the ticket has not changed. A deleted ticket answers 410 with its tombstone; one outside the key's scope answers 404, as if it did not exist.

```bash
curl -i -H "Authorization: Bearer <API key>" http://localhost:8000/v2/tickets/<id>
```

Every v1 answer says that v1 is deprecated and until when it is served (ADR 0004). When v1 does not answer, the entry point does: 502 if it is down, 504 after 90 seconds.

`deno task keys rotate <key id>` replaces a key, keeping its permissions and scope; `deno task keys revoke <key id>` stops it for good (ADR 0003).

## The demonstration: `demo-sync`

With v1 and the entry point running as above, `demo-sync` syncs the Dairy division through v1, then through v2. Between the first pages of each sync, a writer takes on, resolves or closes tickets and deletes recent ones: the same writes, from the same seed, both times. It then compares what each sync collected with the database. It **replaces every node, ticket and API key of the database it writes to**, which must be the entry point's:

```bash
cd demo
ORGANISATION_TOKEN=local-token deno task demo-sync http://localhost:8000      # seed 42; another: ... 7
```

```text
                              pages  collected  lost  duplicated  ghost
v1, offset, latest first         52       2572    23           7     10
v2, cursor, with tombstones      28       2701     0           0      0
```

A ticket is **lost** when the sync never returned it, **duplicated** when it returned the same version twice (a newer version is not a duplicate), and a **ghost** when it was deleted but the copy still holds it. The same seed gives the same counts; the command fails if v2 counts any.

`app_test` is created with the volume, on the first start. To start again from empty databases: `docker compose down -v`.
