# ADR 0013: `web/` on Node and pnpm, the native tooling of a Vue front end

Status: accepted (2026-12-23). Extends ADR 0001.

## Context

ADR 0001 gave each project its runtime's native tooling, and named a web front end as what would reopen it. Milestone 2 adds one: a mobile-first single-page app in Vue 3 and strict TypeScript, for the members of the shop floor (#34).

The tools a Vue app is built and checked with, Vite, `vue-tsc`, Vitest and Playwright, are written for Node, documented for Node, and installed from npm. The rest of the repo runs on Deno and uv, and shares no code with the app: the app calls v2 over HTTP, like any client.

## Decision

**`web/` is a Node project, managed with pnpm**, beside the Deno workspace and the uv project:

- Vite builds it, `vue-tsc` type-checks it, Vitest and Playwright test it;
- CI gains one job, for this toolchain, as ADR 0001 has one per toolchain.

ADR 0001's rule is unchanged: each project uses its runtime's native tooling. `web/` is the first project whose runtime is Node.

## Alternative set aside

**Deno for the front end**, through its npm compatibility. One runtime for every TypeScript of the repo, and one formatter. But Vite's plugins, `vue-tsc` and Vitest each expect Node's module resolution and `node_modules`, and each friction would cost time a 48-hour milestone does not have, in exchange for no check that Node's tools do not already run.

## Consequences

- A contributor to the app installs Node and pnpm as well; one to the APIs still does not.
- No single command checks the whole repo: there is one more per toolchain, listed in the README.
- The app and v2 share no code: the app calls v2 over HTTP, as any client would.
- A Turborepo cache is still not needed: `web/` is the only Node package.

## What would reopen it

- Vite, `vue-tsc` and Vitest running under Deno without friction: `web/` would join the Deno workspace.
- A second Node package, such as a shared design system, or checks slow enough to need a cache across projects, as ADR 0001 foresaw.
