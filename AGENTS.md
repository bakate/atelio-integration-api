## Project Overview

`atelio-integration-api` is a portfolio project: the public integration API of Atelio, a fictional Lean shop-floor platform. Start with `README.md` for the problem and the metrics, then the milestone's spec, issue #14 (`gh issue view 14`), for its scope, the plan and the cut rule. `GLOSSARY.md` settles the words and `docs/adr/` the decisions already recorded. When an issue is ambiguous or time runs short, decide from the spec.

The repo holds three projects, each with its runtime's native tooling (ADR 0001):

```text
legacy/      Django + DRF, the v1 API (uv project). Deliberately dated: offset pagination, one global token.
api/         Deno + Hono + Drizzle, the v2 API and the single entry point: serves /v2, proxies /v1 to legacy.
generator/   Deno, the deterministic, seeded generator of synthetic organisations, sites and tickets.
docs/        GLOSSARY.md, ADRs, Domain Storytelling and Event Storming artifacts.
```

Both APIs read the same PostgreSQL database (Neon in production, `docker compose` locally).

## Main Constraints

1. Zero cost: free plans only (Neon, Deno Deploy, Render, GitHub Actions).
2. Synthetic, deterministic data. Never real customer or personal data.
3. Each milestone ends deployed and demonstrable.
4. Never break a v1 client: the v1 contract tests run through the proxy on every change.

## Domain

Use the terms of `GLOSSARY.md` in code, docs and commits. Respect the decisions in `docs/adr/` (index in `docs/adr/README.md`).

## Working Rules

- Inspect before changing, explain the change briefly, work one step at a time.
- Provide a verification command after each step.
- Avoid unrelated refactors.
- Deliverables (code, docs, ADRs, commits) are in English.

## Code Style

TypeScript follows a data-oriented style: plain immutable data, pure functions separate from data, no domain classes.

- prefer `type` over `interface`
- prefer `Array<Type>` over `Type[]`
- prefer function expressions over function declarations
- prefer descriptive names; keep functions small and focused
- use `Temporal` for instants and date arithmetic, `Intl` to display a date to a person, never `Date`

`deno fmt`, `deno lint` and `deno check` for TypeScript; `ruff` for Python.

## Tests

Tests describe behaviour, never construction: a reviewer reads each one as a scenario of the spec.

- Name each test `Given …, when …, then …`, in the glossary's terms.
- Wiring, transport and fixtures live behind a `createSystemUnderTest` helper, one per module under test (`scope.system.ts` beside `scope.test.ts`); in `legacy/`, one folder per suite, with the `system` fixture in its own `conftest.py`. The body reads as Given, one When (a single action), then Then (the observed result), in the glossary's terms: no path, no query, no row built by hand.
- Each scenario goes red when the behaviour it names breaks. Check it once by breaking the code.
- Test through a public interface: the HTTP API in e2e, a module's exported function.
- Prefer a real dependency (the test database) to a mock of our own code.
- The v1 contract tests are the safety net of the migration: never weaken one to make a v2 change pass.

## Commits and Pull Requests

- Commit subjects and pull request titles follow Conventional Commits, starting in lower case: `feat(api): add …`.
- A pull request holds a single commit: amend it, then `git push --force-with-lease`. It is squash-merged, and its title becomes the commit on `main`; GitHub takes that title from the commit, so keep the two identical.
- The description stays under five lines: what changes, why, and its issue (`Closes #2`, `Refs #1`). The diff, the commit and the CI show the rest.
- Stacked pull requests are merged from the bottom. After each squash merge, rebase the next one: `git rebase --onto origin/main <old-base-commit>`.
- Record a decision a newcomer would ask about as a short ADR in `docs/adr/`, listed in its `README.md`.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues on `bakate/atelio-integration-api`, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
