# ADR 0023: a rule a tool can check lives in the tool, not in prose

Status: accepted (2026-12-27).

## Context

`CODING_STANDARDS.md` held every rule, those a linter can check included: no type assertion, at most two parameters, no `Date`, a scenario's name. In the Deno projects nothing failed when a person or an agent broke one, and an agent had to load them all to respect any. My usual template has just moved such rules into Biome. This repo has no Biome: each project uses its runtime's native tooling (ADR 0001).

## Decision

**A rule a tool can check is a lint error, whose message says what to do instead. Prose keeps the rules that need judgement.**

- **The Deno projects** use a `deno lint` plugin, `lint/coding-standards.ts`, one rule per standard. A built-in rule comes first when there is one, such as `no-non-null-assertion`.
- **`web/`** uses ESLint's own rules when there is one, and a local plugin, `web/lint/coding-standards.ts`, for the others. A rule both linters need has the same name in both, such as `atelio/no-type-assertion`. One rule per standard, rather than selectors gathered under `no-restricted-syntax`: a scenario can tell which rule refused the code, and an ignore comment lifts only the one it names. Two rules are only there: a promise left floating, which needs the types `deno lint` does not have, and an import from another project (ADR 0013).
- **Each rule has scenarios** of refused and accepted code, `lint/coding-standards.test.ts` and `web/tests/lint.test.ts`: a broken selector reports nothing, so a silent rule would look like clean code.
- **An exception is an ignore comment with its reason**, such as the cast in `authorize`, the one function that makes a `Scope` (ADR 0002).
- **The title of a pull request** is checked by a workflow, against the types of Conventional Commits and the scopes of this repo.

## Alternatives set aside

- **Biome for all the TypeScript**, as in the template, with its rules copied as they are. It would be a second linter beside `deno lint`, and would replace ESLint's Vue and vue-i18n rules.
- **One set of rules shared by Deno and ESLint.** Their plugin interfaces look alike but differ, and `web/` shares no code with the rest of the repo (ADR 0013). The few rules both need are written twice, each with its scenarios.
- **The template's layer rules**, such as "`domain` imports no framework". This repo has no such layers (ADR 0012).
- **Git hooks**, for the title and the checks before a push. They need an installation in each clone, and can be skipped. CI is the gate.

## Consequences

- An agent reads a rule when it breaks it, instead of having to remember it.
- The name of a Python scenario is still checked by the reviewer: `ruff` has no rule for it.
- The `deno lint` plugin interface may still change: its scenarios would show it.

## What would reopen it

- A rule ignored often: it needs judgement, and goes back to prose.
