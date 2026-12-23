# ADR 0001: a dedicated repo with each runtime's native tooling

Status: accepted (2026-12-21). Extended by [ADR 0013](0013-web-on-node-and-pnpm.md): `web/` is a Node project.

## Context

The project needs two runtimes. The v1 API is a legacy Django service, in Python; the v2 API and the generator run on Deno. My usual starting point is a pnpm/Turborepo template, made for several Node packages that share one package manager, one task runner and one build cache.

Neither runtime here is Node. Deno brings its own formatter, linter, type checker, test runner and workspaces; uv does the equivalent work for Python's dependencies, beside `ruff` and `pytest`.

## Decision

Atelio's integration API lives in its own repo, and each project uses its runtime's native tooling:

- `api/` and `generator/` form one Deno workspace, checked with `deno fmt`, `deno lint`, `deno check` and `deno test`;
- `legacy/` is a uv project, checked with `ruff` and `pytest`;
- `docker compose` provides the PostgreSQL both share, and CI runs one job per toolchain.

Three things are kept from the template, because they do not depend on its tools:

- its conventions: the code style and working rules of `AGENTS.md`;
- tests written as scenarios, `Given …, when …, then …`;
- decisions recorded as ADRs.

## Alternative set aside

**The pnpm/Turborepo template.** Deno and Python would each need a `package.json` whose scripts only call the real tool. That layer would be accidental complexity: a second dependency manager to install and keep up to date, and a cache with almost nothing to build, in exchange for no check the native tools do not already run.

## Consequences

- A contributor installs Deno, uv and Docker, but neither Node nor pnpm.
- No single command checks the whole repo: there is one per toolchain, listed in the README.
- The two APIs cannot share code. What they share is the database and the v1 contract tests, which is also what a real migration between two stacks has.

## What would reopen it

A Node package joining the repo, such as a web front end, or checks slow enough to need a cache across projects.
