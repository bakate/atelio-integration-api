## Project Overview

`atelio-integration-api` is a portfolio project: the public integration API of Atelio, a fictional Lean shop-floor platform. Start with `README.md` for the problem and the metrics, then the milestone's spec, issue #14 (`gh issue view 14`), for its scope, the plan and the cut rule. `GLOSSARY.md` settles the words and `docs/adr/` the decisions already recorded. When an issue is ambiguous or time runs short, decide from the spec.

The repo holds five projects, each with its runtime's native tooling (ADR 0001):

```text
legacy/      Django + DRF, the v1 API (uv project). Deliberately dated: offset pagination, one global token.
api/         Deno + Hono + Drizzle, the v2 API and the single entry point: serves /v2, proxies /v1 to legacy.
generator/   Deno, the deterministic, seeded generator of synthetic organisations, sites and tickets.
demo/        Deno, demo-sync: the same sync through v1 and v2 under a concurrent writer, compared with the database.
web/         Node + pnpm, Vue 3 + Vite, the shop-floor app (ADR 0013). A client of v2 over HTTP only.
docs/        GLOSSARY.md, ADRs, Domain Storytelling and Event Storming artifacts.
```

Both APIs read the same PostgreSQL database (Neon in production, `docker compose` locally).

## Main Constraints

1. Zero cost: free plans only (Neon, Render, GitHub Actions).
2. Synthetic, deterministic data. Never real customer or personal data.
3. Each milestone ends deployed and demonstrable.
4. Never break a v1 client: the v1 contract tests run through the proxy on every change.

## Domain

Use the terms of `GLOSSARY.md` in code, docs and commits. Respect the decisions in `docs/adr/` (index in `docs/adr/README.md`).

## Working Rules

- Inspect before changing, explain the change briefly, work one step at a time.
- Provide a verification command after each step.
- Avoid unrelated refactors.
- **Finishing an issue**: run `scripts/run-locally.sh --check` until it ends on "Every check passed.", then screenshot each screen of the app the issue changed, 360 pixels wide, and put both in your report.
- Deliverables (code, docs, ADRs, commits) are in English.

## Coding standards

Before writing or reviewing code, a test, a commit or a pull request, read `CODING_STANDARDS.md`.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues on `bakate/atelio-integration-api`, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
