# How this was built

Milestone 1 was built in about 48 hours by one person and coding agents (Claude Code). The agents wrote most of the code; I wrote the problem, chose the decisions, and decided what reached `main`. This page describes the setup: the feedback loops that let me trust code I did not type, the artifacts the agents worked from, and what I kept for myself.

## The setup

- **One slice, one agent, one worktree.** Spec #14 is cut into slices, #2 to #12, each a GitHub issue with *What to build*, *Acceptance criteria* and *Blocked by*. An agent takes one with `/implement <issue>`, in a worktree of its own, and ends with one pull request of one commit.
- **Skills, not long prompts.** The same few instructions every time: `/domain-modeling` for the glossary and the ADRs, `/tdd` for the red-green loop, `/code-review` for the review, `/pr` for the description. A prompt is then one line: the issue's URL.
- **The repo carries the context.** An agent starts cold. What it needs to decide is written where it will look: `AGENTS.md`, then the spec, `GLOSSARY.md`, the ADRs and `CODING_STANDARDS.md`.

## The artifacts that mattered

| Artifact | What it gives an agent |
| :------- | :--------------------- |
| [Spec #14](https://github.com/bakate/atelio-integration-api/issues/14) | The problem, the user stories, the decisions already made, how to test, and **the cut rule**: at H24, if the v2 list with its scope is not green, cut the `ETag`, then the tracing; never the v1 contract tests or `demo-sync`. An agent short of time decides from it instead of asking. |
| [`GLOSSARY.md`](../GLOSSARY.md) | One word per concept, with the words to avoid. Test names, errors and commits use it, so a reviewer reads a scenario in the language of the spec. |
| [The modeling](modeling/) | Domain Storytelling of the BI sync and Event Storming of a ticket's life. Its hot spots (HS1 to HS4) became the open questions of ADR 0005, answered before the cursor was written. |
| [The ADRs](adr/README.md) | Each decision with what was set aside and what would reopen it. An agent that wants to diverge must flag the ADR, not silently rewrite it. |
| [`CODING_STANDARDS.md`](../CODING_STANDARDS.md) | Only what `deno fmt`, `deno lint` and `ruff` do not check: parse at the boundary, a lookup table over a chain of `if`, one source for each constant, comments only for a why. `/implement` reads it before the first line, so the review confirms it rather than discovers it. |

## The feedback loops

An agent's code is as good as what tells it it is wrong. Each loop below runs on every change, locally and in CI, and catches what the others cannot.

**Type checks.** `deno check` in strict mode, with no `any` and no `as` cast to silence it. Untrusted input is `unknown` until a Zod schema reads it. The rules that matter most are types: a `Scope` can only come from `authorize`, so a query cannot read a branch without a permission having been checked (ADR 0002). A type error is the fastest and cheapest correction an agent gets.

**Format and lint.** `deno fmt`, `deno lint`, `ruff`. They settle style before review, so no human comment is spent on it.

**Scenarios against the real database.** Every test reads `Given …, when …, then …`, goes through a public interface, mostly HTTP, and runs on PostgreSQL in a transaction rolled back at the end. No mock of our own code: the promise that no ticket is lost depends on how PostgreSQL behaves under concurrent writes, which a fake cannot show (ADR 0008). An agent must check that a new test goes red by breaking the code once, so that a test that passes for the wrong reason does not get in.

**The v1 contract tests.** v1's own `pytest` scenarios record the answers v1 clients rely on, with the rows they came from, in [`v1-tickets.json`](../legacy/tests/contract/v1-tickets.json). The Deno suite replays them through the entry point, against the real v1. They are the safety net of the migration, and the standards forbid weakening one to make a v2 change pass.

**`demo-sync` as an acceptance test.** The demonstration is also a test: with a fixed seed, v1 must lose, duplicate and leave ghost tickets, and v2 none. If v2 ever counts one, CI fails.

**Review on two axes.** `/code-review` runs two reviewers in parallel: one against the coding standards, one against the issue's acceptance criteria. The agent then proposes which findings to apply, and I choose. On #9, I applied two refactorings and left a minor duplication; on #10, a readability fix and a moved comment, not a proof type the agent itself advised against with a single caller.

## What I kept for myself

- **The problem and the cut.** The spec, its metrics and its cut rule are mine. Agents implement slices; they do not re-plan the milestone.
- **Decisions.** An agent drafts an ADR with its alternatives; it is accepted when I accept it.
- **Publishing.** An agent commits, pushes and opens a pull request when I ask, never on its own. I merge.
- **Production.** The deployment's secrets, Neon's connection string and v1's organisation tokens, are entered in Render's dashboard, not given to an agent. An agent writes `render.yaml` and the steps of the README; it does not deploy.
- **The contract with v1 clients.** No agent may change a recorded v1 answer.

## Where I rejected the AI's proposal

**A context file committed as a deliverable.** To hand milestone 1 over to a fresh agent, I had another agent write a design brief, a long summary of my intentions. The first agent committed it as `docs/design-brief.md` and kept it in the modeling pull request (#13). I had it removed. A brief is a prompt: it was useful once, to start, and would have aged into a second, unargued source of truth beside the spec and the ADRs.

**Too many slices.** The first cut of the spec had more tickets than the 48 hours could carry. Each slice costs a pull request, a review and a rebase of the ones stacked on it. I asked for fewer, larger slices; they became #2 to #12.

**Deno Deploy.** The spec, drafted with an agent, put the entry point on Deno Deploy. When Deno Deploy announced its shutdown for April 2027, v1 still had to be served until 2028 behind that entry point. I moved both services to Render (ADR 0009).

And once, the other way round: I suggested Terraform, from Neon to Render, as another of my projects does. The agent argued against it from that project's own history: Render's provider cannot update a free service, Neon's is in beta, and `render.yaml` already declares both services. I agreed, and ADR 0009 records what would reopen it.
