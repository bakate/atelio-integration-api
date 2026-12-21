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

Then serve v1 on that history:

```bash
cd legacy
export DJANGO_DEBUG=1 DJANGO_SECRET_KEY=local
export ORGANISATION_TOKENS=1=local-token   # <organisation id>=<token>, separated by commas
uv run python manage.py runserver
curl -H 'Authorization: Token local-token' 'localhost:8000/v1/tickets?offset=0&limit=2'
```

The responses v1 clients rely on are recorded in [`legacy/tests/contract/v1-tickets.json`](legacy/tests/contract/v1-tickets.json), with the rows they were recorded from.

To sync the tickets of a division on v2, issue an API key scoped to its node (2 is the Dairy division) and start the API, after stopping v1, which uses the same port:

```bash
cd api
deno task keys issue --client "Dairy BI" --scope 2 --permission tickets:read   # shows the key, once
deno task dev

curl -H "Authorization: Bearer <API key>" http://localhost:8000/v2/tickets
```

Each page returns the tickets and tombstones changed since the previous one, oldest change first, with a `next_cursor`. Send it back as `?cursor=<next_cursor>` while `has_more` is true, then keep it: the next sync starts from it. `?updated_after=2026-12-01T00:00:00Z` starts a sync from a date instead of the beginning (ADR 0005).

`deno task keys rotate <key id>` replaces a key, keeping its permissions and scope; `deno task keys revoke <key id>` stops it for good (ADR 0003).

`app_test` is created with the volume, on the first start. To start again from empty databases: `docker compose down -v`.
