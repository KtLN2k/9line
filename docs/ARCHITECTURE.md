# 9line — Architecture

Decisions are recorded as ADRs in [`docs/adr`](adr). This file is the map.

## Stack (versions pinned in lockfile; checked against npm on 2026-12-09)
| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript (strict) | Shared types between SPA, Worker and domain logic. |
| Runtime | Cloudflare Workers (`nodejs_compat` off by default) | Edge, cheap at pilot scale, D1/R2/Queues native. Not full Node — every dependency is checked for Workers compatibility. |
| Build | Vite 8 + `@cloudflare/vite-plugin` 1.72 | One dev server runs the SPA *and* the real Worker runtime (workerd) with local D1. Pinned to 1.x: 2.0 (released 2026-12-08) drops `wrangler.jsonc` for `cloudflare.config.ts`; migrate once it settles. |
| API | Hono 4.13 (5.0 is brand new; upgrade later) | Small, Workers-native, typed middleware. |
| UI | React 19, React Router 7 (library mode), Tailwind CSS 4, lucide-react | Brief default. |
| Validation | Zod 4 | Shared request/response contracts in `packages/shared`. |
| DB | Cloudflare D1 (SQLite) | Numbered SQL migrations in `/migrations`. |
| Files | D1 blobs now (≤600 KB, resized to WebP in the browser), R2 later | Logos, covers, gallery served by `/api/v1/media/:id`. Moving to R2 needs a bucket the owner creates. |
| Async | Queues + Cron Triggers (Stage 5) | Notification outbox delivery, reminders, calendar sync. |
| Auth | Own module: PBKDF2 passwords, hashed session tokens, Google/Apple OAuth when configured (ADR-0003) | Small surface, our D1 schema, no extra runtime dependency. |
| Tests | Vitest 5 (+ `@cloudflare/vitest-plugin`, the renamed `vitest-pool-workers`), Playwright 1.63, axe-core | Real runtime for integration tests. |
| Lint/format | Biome 2 | One fast tool for lint + format. |
| Fonts | Heebo via `@fontsource` (SIL OFL 1.1), self-hosted | License permits bundling. |

## Repository layout
```
apps/web/                 Single deployable: SPA + Worker
  src/                    React app (routes, components, styles)
  worker/                 Hono API + HTML meta injection for public pages
  test/                   Worker integration tests (real workerd + D1)
  e2e/                    Playwright end-to-end + a11y + screenshots
  wrangler.jsonc          Bindings per environment (dev / preview / production)
packages/shared/          Pure domain code: money, time/DST, slug, i18n strings, contracts
migrations/               D1 SQL migrations, numbered, forward-only
seed/                     Dev/preview-only demo seed (clearly marked "דמו")
docs/                     Product, design, architecture, roadmap, tests, ADRs, wireframes
```
ADR-0001 explains why the SPA and API ship as **one Worker** rather than separate `apps/web` + `apps/api`.

## Request routing (one Worker)
```
GET /api/v1/*         → Hono API (JSON, versioned)
GET /b/:slug          → Worker loads the published business, injects <title>, description,
                        Open Graph, canonical into index.html, then the SPA hydrates.
                        Draft/unknown → 404 page with noindex.
everything else       → static assets / SPA fallback (not_found_handling: single-page-application)
```
Public pages get correct metadata without a full SSR framework. Revisit (ADR) if SEO data shows we need full SSR.

## API conventions
- Prefix `/api/v1`. JSON only. Errors: `{ "error": { "code": "SLOT_TAKEN", "message": "…he…", "traceId": "…" } }`.
- Status codes: 400 validation, 401 unauthenticated, 403 forbidden, 404 not found (also for other tenants' resources), 409 conflict, 422 business-rule violation, 429 rate limit.
- Lists: cursor pagination `?cursor=&limit=` (max 100).
- Every response carries `x-trace-id`. Logs are structured JSON, no PII beyond ids.
- Contracts live in `packages/shared/src/contracts`; OpenAPI is generated from them in Stage 3.

### Endpoint plan
| Area | Endpoints (v1) | Stage |
|---|---|---|
| Health | `GET /health` | 1 |
| Public | `GET /public/businesses/:slug`, `GET /public/businesses/:slug/availability?serviceId&staffId&from&to` | 1 / 3 |
| Booking | `POST /public/businesses/:slug/bookings` (Idempotency-Key), `GET/PATCH/DELETE /bookings/manage` (token in header/body, not URL query logged) | 3 |
| Owner | `/owner/businesses/:id/{services,staff,hours,exceptions,bookings,customers,profile,media}` | 2–4 |
| Admin | `/admin/{businesses,campaigns,creatives,flags,metrics,audit}` | 6 |

## Data model
Full DDL: [`migrations/0001_init.sql`](../migrations/0001_init.sql). Principles:
- Every tenant table has `business_id` + FK + index; every owner query filters by the membership-derived `business_id`.
- Times are UTC epoch milliseconds (`INTEGER`). Business timezone stored per business (default `Asia/Jerusalem`).
- Money is integer agorot. Bookings snapshot service name, price and duration.
- IDs are random (`crypto.randomUUID()`), never sequential in URLs.
- Secrets/tokens: only hashes (booking tokens, session tokens) or AES-GCM ciphertext (calendar OAuth tokens).
- Soft-delete (`archived_at`) for services/staff so history is preserved.

## Availability & concurrency (ADR-0002)
- Availability is computed on the server from weekly hours (local wall time) → converted per date to UTC
  instants using the business timezone, minus breaks, exceptions/time-off, existing reservations, lead time and horizon.
- Write path: one `D1.batch()` (a single SQLite transaction) that inserts the booking row, one
  `booking_reservations` row per 5-minute tick covering `[start - buffer_before, end + buffer_after)`, and the
  `booking_events` row. `UNIQUE(resource_id, tick)` makes any overlap fail the whole batch → 409.
- Reschedule = one batch: delete old ticks + insert new ticks + update booking. If the insert conflicts the
  delete rolls back, so the old slot is never released early.
- Constraint: durations and buffers are multiples of 5 minutes (validated by schema).

## Environments
| | dev (local) | preview | production |
|---|---|---|---|
| Worker | `wrangler dev` / Vite | `9line-preview` | `9line` |
| D1 | local SQLite (miniflare) | `9line-preview-db` | `9line-db` |
| R2 / Queues | local | `-preview` buckets/queues | prod |
| OAuth callback | `http://localhost:5173` | preview URL | prod domain |
| Secrets | `.dev.vars` (gitignored, from `.dev.vars.example`) | `wrangler secret` | `wrangler secret` |

No production credentials ever exist in dev. Migrations run on preview before production.
Nothing is deployed by this repository's CI; deploys require Ben's explicit approval (ROADMAP Stage 7).

## Security baseline
Deny-by-default authorization middleware; cross-tenant tests; HttpOnly + Secure + SameSite=Lax cookies;
CSRF protection on cookie-authenticated mutations (Origin check + token); strict CSP
(`default-src 'self'`, no inline scripts); parameterized SQL only; rate limiting on public write endpoints;
uploads validated by magic bytes + size; no user HTML; sanitized logs; health endpoint exposes no config.

## Backup / restore
D1 Time Travel (point-in-time restore, 30 days on paid plans) + scheduled `wrangler d1 export` to a private
R2 bucket. A restore drill is a Stage 7 exit criterion; runbook lives in `docs/RUNBOOK.md` (Stage 7).
