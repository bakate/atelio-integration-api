`atelio-integration-api` is a portfolio project: the public integration API of Atelio, a fictional Lean shop-floor platform. The linters enforce the rules a tool can check, and each error says what to do instead: fix the code rather than the rule. An ignore comment needs a reason a reviewer would accept.

Five projects, each with its runtime's native tooling (ADR 0001), and one PostgreSQL database that both APIs read:

```text
legacy/      Django + DRF, the v1 API (uv). Deliberately dated: offset pagination, one global token.
api/         Deno + Hono + Drizzle, the v2 API and the single entry point: serves /v2, proxies /v1 to legacy.
generator/   Deno, the deterministic, seeded generator of synthetic organisations, sites and tickets.
demo/        Deno, demo-sync: the same sync through v1 and v2 under a concurrent writer, compared with the database.
web/         Node + pnpm, Vue 3 + Vite, the shop-floor app. A client of v2 over HTTP only (ADR 0013).
```

## Where to look

- `CODING_STANDARDS.md`: the rules that need judgement. Read it before writing or reviewing code, a test, a commit or a pull request.
- `GLOSSARY.md`: the domain terms. Read it before naming anything, in code, docs or commits.
- `docs/adr/README.md`: the decisions. Read the ADRs of the area you change; if you contradict one, flag it. Record a new one for a decision a newcomer would ask about.
- `gh issue view 14`: the milestone's spec. Decide from it when an issue is ambiguous or time runs short.
- `docs/agents/`: read `issue-tracker.md` before creating or updating an issue, `domain.md` before exploring the domain docs.
- `lint/` and `web/lint/`: the checked rules. Read ADR 0023 before adding one.

## Constraints

1. Zero cost: free plans only (Neon, Render, GitHub Actions).
2. Synthetic, deterministic data. Never real customer or personal data.
3. Each milestone ends deployed and demonstrable.
4. Never break a v1 client: the v1 contract tests run through the proxy on every change.

## Working rules

- Explain a change briefly before making it, work one step at a time, and give a verification command after each.
- Deliverables (code, docs, ADRs, commits) are in English.
- **Checking a change**: `deno task verify` at the root, `pnpm verify` in `web/`, and in `legacy/` `uv run ruff format --check && uv run ruff check && uv run pytest`.
- **Finishing an issue**: run `scripts/run-locally.sh --check` until it ends on "Every check passed.", then screenshot each screen of the app the issue changed, 360 pixels wide, and put both in your report.
