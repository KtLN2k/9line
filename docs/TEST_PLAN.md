# 9line — Test plan

Commands (root): `pnpm typecheck`, `pnpm lint`, `pnpm test` (unit + Worker integration), `pnpm e2e`
(Playwright against a production build served by `vite preview`, which runs the real Worker + local D1).

## Layers
| Layer | Tool | Where | Runs in CI |
|---|---|---|---|
| Unit (pure domain) | Vitest | `packages/shared/test` | ✔ |
| Worker integration (real workerd + D1 + migrations) | Vitest + `@cloudflare/vitest-pool-workers` | `apps/web/test` | ✔ |
| E2E (desktop + mobile viewports) | Playwright (Chromium) | `apps/web/e2e` | ✔ |
| Accessibility (automated) | `@axe-core/playwright`, WCAG 2.0/2.1/2.2 A+AA rules | `apps/web/e2e/a11y.spec.ts` | ✔ |
| Accessibility (manual) | Keyboard-only, VoiceOver iOS, TalkBack, 200% zoom | checklist below | per stage |
| Visual | Playwright screenshots at 320/375/390/430/768/1024/1440 | `pnpm screenshots` → `docs/screenshots` | on demand |
| Performance | Lighthouse (mobile, simulated 4G, Moto G-class CPU) on preview | Stage 7 | — |

## Stage 1 coverage
- Money: agorot formatting with ₪ and `he-IL`, parsing user input, rejecting fractions of agora.
- Time: local wall time → UTC in Asia/Jerusalem across DST start (spring gap → `nonexistent`) and DST end
  (fall overlap → earliest + flagged `ambiguous`); day boundaries; week starts Sunday.
- Slug: normalization, Hebrew input → transliteration not attempted (rejected with helpful message), reserved
  routes, length 3–40, collapse dashes.
- Worker: health has no secrets; published business returns 200 with services sorted; draft → 404; unknown → 404;
  suspended → 404; JSON error shape + `x-trace-id`; security headers (CSP, nosniff, frame-ancestors).
- `/b/:slug` HTML: title/OG/canonical injected for published; `noindex` for missing/draft.
- E2E: landing renders RTL Hebrew; header nav anchors; CTA routes; demo page shows services with ₪ and minutes;
  mobile bottom CTA visible; app shell navigation on desktop and mobile; no horizontal scroll at 320px.
- axe: landing, business page, app shell, legal page — zero violations.

## Stage 3+ obligations (from brief §9, §16)
Concurrency (N parallel identical bookings → exactly one success), durations/buffers, midnight crossing, DST,
time-off, cancel→rebook, reschedule atomicity, manual & external blocks, idempotency-key replay, expired/forged
token, wrong tenant (404), forbidden role (403), malformed upload (magic bytes), OAuth error paths, notification
failure does not lose booking, archived services hidden but history intact, cache invalidation after publish.

## Manual checklist per stage
Keyboard-only through the main flow; focus visible everywhere; screen reader announces errors and step
changes; 200% zoom no loss; landscape phone; long Hebrew business names; iOS Safari safe-area; reduced motion.
