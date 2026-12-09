# ADR-0001: Ship SPA and API as one Cloudflare Worker

- Status: accepted (Stage 1)
- Date: 2026-12-09

## Context
The brief suggests `apps/web`, `apps/api`, `packages/shared` and asks for SEO on public business pages.
Two Workers (SPA + API) would mean cross-origin cookies, CORS, two deploys and two sets of bindings per environment.

## Decision
One deployable in `apps/web`: React SPA as static assets plus a Hono Worker in `apps/web/worker`, built with
`@cloudflare/vite-plugin`. Domain code that must be shared and unit-tested without a runtime goes into
`packages/shared`. Public business pages get server-injected `<title>`, description, Open Graph and canonical
tags (HTMLRewriter over `index.html`) instead of a full SSR framework.

## Consequences
- Same-origin API → first-party cookies, no CORS, simpler CSRF story.
- One `wrangler.jsonc` with `env.preview` / `env.production`.
- Content of public pages renders client-side; crawlers that do not run JS see correct metadata but not the
  service list. If pilot data shows SEO matters beyond metadata, revisit with React Router framework-mode SSR on Workers.
- `apps/api` can still be split out later because the Hono app is self-contained in `worker/`.
