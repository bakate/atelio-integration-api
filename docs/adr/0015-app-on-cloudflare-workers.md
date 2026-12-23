# ADR 0015: the app on Cloudflare Workers, not Pages

Status: accepted (2026-12-23)

## Context

The spec (#34) put the app on Cloudflare Pages, free, with a preview URL for every pull request (#37). When the app was deployed, Cloudflare's dashboard no longer offered Pages for a new project connected to Git: only a Worker, built by Workers Builds, which serves static assets on its free plan and builds a preview of every branch other than the production one.

The two name their previews differently. Pages serves a preview one label below the project, `<deployment>.<project>.pages.dev`; Workers puts the preview's name before the Worker's, `<preview>-<worker>.<account>.workers.dev`. v2 allows the app and its previews through CORS, so its rule follows the host's.

## Decision

**The app is a Worker that serves `web/dist` as static assets**, declared in `web/wrangler.jsonc`, with Workers Builds' preview builds on.

**v2 allows the origin in `APP_ORIGIN` and its previews**: the same protocol and port, and a host made of one DNS label, a dash, then the app's host. Only the account's owner can deploy under its `workers.dev` subdomain, so no one else can serve a page from an allowed origin.

## Alternative set aside

**Pages, as the spec said**, through Wrangler or the API instead of the dashboard. Its previews are linked from pull requests by its GitHub integration. But a project the dashboard no longer offers to create is one Cloudflare is moving away from, and the free plan of Workers serves the same static files.

## Consequences

- `wrangler` is a development dependency of `web/`: the deploy and preview commands run the version the lockfile pins.
- `VITE_ENTRY_POINT_URL` is read by Vite at build time: it is a build variable of the Worker, not a runtime one.
- Moving the app to another host means changing the CORS rule of previews with it.

## What would reopen it

- Workers Builds stopping to build previews of branches, or a preview name that is not a single DNS label.
- A custom domain for the app: its previews would then follow that domain's rule.
