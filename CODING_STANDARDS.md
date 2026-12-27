# Coding standards

The rules that need judgement, for the TypeScript, the Python and their tests, and for how a change reaches `main`. What a tool can check is in the formatters, the linters and the type checkers instead (ADR 0023).

## Data-oriented TypeScript

Plain immutable data, pure functions separate from data, no domain classes.

- Data shapes are `Readonly`, lists `ReadonlyArray`.
- Small functions with one purpose.

## Types and errors

A value whose shape is unknown, such as the result of `JSON.parse`, is `unknown` until a schema reads it.

An expected failure, such as a malformed cursor, is a value the caller must narrow, never an exception: a union such as `{ outcome: "read" } | { outcome: "malformed" }` (`decodeCursor`). `throw` is kept for programmer errors and for invalid configuration at startup.

A domain concept that a primitive would blur gets its own type, such as `Scope`, which only `authorize` makes (ADR 0002). A branded type needs one cast, in the only function that makes it, where the lint rule is ignored with its reason.

## Parse at the boundary, trust inside

Untrusted input (HTTP, environment, storage, a cursor) is validated once, at the boundary, with a Zod schema, and the inferred type carries the guarantee inward. Inside the boundary, a value typed `string` is a valid string: use it directly. Absence is modelled in the schema and the type (`.optional()`, `.default()`, discriminated unions), so the compiler, not a runtime check, says when a value can be missing.

Configuration is read from the environment once, at startup, by the module that owns it, through a schema that fails fast on a mistyped value: `v1Service()` refuses a `V1_URL` that is not an HTTP URL.

## Single source of truth

Every shared constant, list or type lives in one module and is imported everywhere else, tests included. Tests import the production values (`MAXIMUM_LIMIT`, `V1_DEPRECATION`, the problem tables), so a change in one place reaches the whole suite.

## Lookup tables for value mapping

When code maps one value to another, write a typed lookup object and index it. Keep `if` and ternaries for genuinely different behaviour.

```ts
const CURSOR_ERRORS = {
  "malformed": "The cursor is malformed or was changed. …",
  "from another scope": "The cursor was returned to an API key with another scope. …",
} as const satisfies Record<Exclude<DecodedCursor["outcome"], "read">, string>;
```

`satisfies Record<…>` makes the compiler flag the missing entry when a new outcome is added.

## Named intent over clever chains

Choose the pipeline a reader parses in one pass: `map` and `filter` over `reduce`. When a chain or a comparator encodes an idea, extract it into a small named function (`readDeprecationDate`, `startAfter`) so the call site states the intent. When the same values always travel together, a type that owns them reads better than a parameter object, such as `V1Service`.

## Honest complexity

Know the Big O of every loop. A search inside a loop (`find`, `includes`, `indexOf`) makes it quadratic: build a `Map` or a `Set` once, before the loop. In SQL, the scope and the page are conditions of the query, never filters on rows already loaded (ADR 0002).

## YAGNI

Build what the current issue asks for. Options, parameters and abstractions arrive with their second real caller.

## Comments only when essential

A comment stays only for a why the code cannot show, in one line when it can:

- **security**: what keeps a secret out of a response or a log, such as an API key stored hashed;
- **privacy**: what personal data must not leave, and why;
- **a workaround** for a bug or a limit of a library, a runtime or a server;
- **an external constraint**: a protocol, an RFC, a provider's limit, a rule another tool or ADR depends on, the reason of an ignored lint rule.

```ts
// RFC 9745: a Unix time in seconds, after an @.
const toDeprecationDate = (time: string): string => …

// Not: "Writes the deprecation date."
```

A type gets a doc comment only when it holds an invariant a reader could break, such as `Position` or `Scope`. The same rule applies to configuration files (YAML, JSON with comments) and to Python.

## Tests are behaviour scenarios

Tests describe behaviour, never construction: a reviewer reads each one as a scenario of the spec.

- **Its name.** `Given …, when …, then …`, in the words of `GLOSSARY.md`. In Python, `test_given_…_when_…_then_…`, which no tool checks.
- **Its body.** Wiring, transport and fixtures live behind a `createSystemUnderTest` helper, one per module under test (`scope.system.ts` beside `scope.test.ts`); in `legacy/`, one folder per suite, with the `system` fixture in its own `conftest.py`. The body reads as Given, one When (a single action), then Then (the observed result), in the glossary's terms: no path, no query, no row built by hand.
- **What it observes.** A public interface: the HTTP API in e2e, a module's exported function.
- **Its value.** It goes red when the behaviour it names breaks: check it once by breaking the code.
- **Its dependencies.** A real one, such as the test database, over a mock of our own code. A stand-in is for what we cannot make misbehave, such as a v1 that falls silent.

The v1 contract tests are the safety net of the migration: never weaken one to make a v2 change pass.

## Commits and pull requests

- A pull request holds a single commit: amend it, then `git push --force-with-lease`. It is squash-merged and its title, which CI checks, becomes the commit on `main`: keep the title and the commit's subject identical.
- The description stays under five lines: what changes, why, and its issue (`Closes #2`, `Refs #1`). The diff, the commit and the CI show the rest.
- Stacked pull requests are merged from the bottom. After each squash merge, rebase the next one: `git rebase --onto origin/main <old-base-commit>`.
