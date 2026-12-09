# 9line — Roadmap & PR order

Each stage = one small PR from its own branch, reviewed by Ben. No merge, deploy or live provider
activation without Ben's explicit approval. CI red = not mergeable.

| # | Stage | Branch (suggested) | Exit criteria | External dependencies |
|---|---|---|---|---|
| 0 | Discovery & plan | `claude/9line-queue-management-*` | PRODUCT, DESIGN, ARCHITECTURE, ROADMAP, TEST_PLAN, ADRs, wireframes | — |
| 1 | Foundation | same branch (this PR) | Monorepo builds; RTL tokens; logo; primitives; responsive shell; CI; schema + seed; landing + demo business page; unit/integration/E2E/a11y tests green; screenshots | — |
| 2 | Auth, onboarding, public pages | `stage-2-onboarding` | Real sign-up (Google + magic link); memberships; onboarding w/ incremental save; slug rules; R2 uploads; publish/draft; cross-tenant tests | Google OAuth client, email provider + sender domain, Cloudflare account (preview D1/R2) |
| 3 | Booking core | `stage-3-booking` | Availability engine; booking flow; 409 handling; manage link (token hash); cancel/reschedule atomic; concurrency + DST tests; E2E book→cancel | — |
| 4 | Owner dashboard | `stage-4-dashboard` | Today, calendar (day/week/month), bookings, services, customers, team (data model always; UI per scope), page editor + preview + QR, audit log | — |
| 5 | Integrations | `stage-5-integrations` | ICS; email outbox + Queues + retries/dead-letter; reminders; Google Calendar (only with credentials); PWA; Web Push (opt-in) | Google Calendar API OAuth consent, VAPID keys, email provider |
| 6 | Admin & ads | `stage-6-admin-ads` | `/admin` metrics, moderation, suspension, feature flags, house-ads campaigns (off by default), kill switch, no PII | Ad provider approval (only if/when Ben decides) |
| 7 | QA & pilot | `stage-7-qa` | Responsive matrix screenshots, a11y manual pass, security review, perf (LCP/CLS measured), restore drill, preview E2E, go/no-go doc | Legal review (privacy/terms/accessibility statement), domain |

## Stage 1 deliverables (this PR)
- [x] Stage 0 docs + ADR-0001..0003 + wireframes
- [x] pnpm workspace, TS strict, Biome, Vitest, Playwright, GitHub Actions CI
- [x] `packages/shared`: money (agorot ↔ ₪), timezone/DST helpers, slug normalization + reserved words, Hebrew strings, error contract
- [x] `migrations/0001_init.sql` — full V1 schema; `seed/dev-demo.sql` marked demo
- [x] Worker: `/api/v1/health`, `/api/v1/public/businesses/:slug` (published only), meta injection on `/b/:slug`, security headers, trace id, JSON errors
- [x] Web: landing, demo public business page (read-only, booking CTA labeled "בקרוב"), legal page drafts, login/register placeholders labeled as not active yet, owner app shell (desktop sidebar / mobile bottom nav) with honest empty states
- [x] Tests run locally and in CI; screenshots at 375/390/768/1440

## Later / explicitly not V1
Payments, invoices, marketplace, native apps, loyalty, AI, multi-branch, paid WhatsApp/SMS.
