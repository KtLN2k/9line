# 9line.

**העסק שלך. הזמן שלך.**

מערכת ישראלית לניהול תורים בחינם, ללא הגבלה. המודל העסקי מבוסס על פרסום לא פולשני בעמודים עסקיים ציבוריים.

![9line logo](assets/brand/9line-logo-dark.svg#gh-dark-mode-only)
![9line logo](assets/brand/9line-logo-light.svg#gh-light-mode-only)

## Start here
- [Master product and development prompt](docs/CLAUDE-MASTER-PROMPT.md)
- [Brand and responsive design guide](docs/BRAND.md)
- [Design tokens](assets/brand/tokens.css)

Brand: orange `#FF7A32`, black `#141414`, white and neutral gray. Hebrew RTL, responsive web/PWA, original minimalist editorial design.

The app works end to end: an owner registers, sets up the business in 5 steps, publishes `/b/{slug}`, customers book without an account, and the booking shows up in the owner's calendar. Only the house-ad slot exists; no external ad network is active.

## Development

Requires Node 22 and pnpm 10 (`corepack enable`). No Cloudflare account is needed locally.

```bash
pnpm install
pnpm db:migrate && pnpm db:seed   # local D1 (Miniflare) + clearly-marked demo data
pnpm dev                          # http://localhost:5173  (SPA + Worker API)
pnpm lint && pnpm typecheck && pnpm test   # unit + Worker/D1 integration
pnpm e2e                          # Playwright desktop + mobile, axe a11y
pnpm screenshots                  # writes docs/screenshots/*.png
```

Layout: `apps/web` (React SPA + Hono Worker, one deployable), `packages/shared` (domain logic, Hebrew strings,
contracts), `migrations/` (D1 schema), `seed/` (dev-only demo). Plan & decisions: [docs/PRODUCT.md](docs/PRODUCT.md),
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/ROADMAP.md](docs/ROADMAP.md), [docs/adr](docs/adr). Native app plan (draft): [docs/APP-PLAN.md](docs/APP-PLAN.md).
Nothing in this repository deploys by itself; Cloudflare builds `main` automatically after a reviewed merge.

## Deploying a branch that adds a migration
Migrations are forward-only SQL files in `migrations/`. Before (or right after) merging, the owner applies the new
ones to the target D1, for example `wrangler d1 migrations apply 9line-preview-db --env preview --remote`.
Never edit a migration that has already been applied.

## External configuration (Worker secrets, set by the owner, never committed)
Everything below is optional: without it the feature is hidden or marked "לא מוגדר" in the UI, never faked.

| Secret / setting | Turns on |
|---|---|
| `RESEND_API_KEY`, `EMAIL_FROM` (verified sender domain) | Welcome, verification, password reset, booking confirmation, reminder, reschedule, cancellation and owner emails |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. Redirect URI `${PUBLIC_ORIGIN}/api/v1/auth/oauth/google/callback` |
| …plus `TOKEN_ENCRYPTION_KEY` | Google Calendar sync. Redirect URI `${PUBLIC_ORIGIN}/api/v1/integrations/google/callback` |
| `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `TOKEN_ENCRYPTION_KEY` | Sign in with Apple. Return URL `${PUBLIC_ORIGIN}/api/v1/auth/oauth/apple/callback` |
| `APPLE_BUNDLE_ID` (with the Apple secrets above) | Sign in with Apple from the iOS app, and iOS Universal Links |
| `ANDROID_PACKAGE_NAME`, `ANDROID_CERT_SHA256` | Android App Links (`/.well-known/assetlinks.json`) |
| Cron trigger (every 15 min) in `wrangler.jsonc` | Reminders, email retries and calendar sync retries (immediate sends happen right after each booking change) |
| `UPDATE users SET is_super_admin = 1 WHERE email = '…'` | Access to `/admin` |

Step-by-step setup for each (Google Cloud, Apple Developer, Resend DNS, Cloudflare secrets):
[docs/SETUP-INTEGRATIONS.md](docs/SETUP-INTEGRATIONS.md). The Apple Calendar subscription feed needs no setup.

Not built yet: two-way calendar sync (9line writes to Google; Google edits do not flow back), WhatsApp/SMS
messages (the one SMS is the code for finding bookings by phone), external ad networks (AdSense), R2 media storage, payments. See [ADR-0003](docs/adr/0003-auth.md) for
auth details.

### חוויית בעל עסק עם נתוני דוגמה מקומיים

לאחר `pnpm db:migrate`, השאירו את `pnpm dev` רץ. בחלון נוסף הריצו אחת מהפקודות:

- `node scripts/seed-owner-demo.mjs new` — חשבון חדש ללא עסק, לפתיחת תהליך ההקמה מההתחלה.
- `node scripts/seed-owner-demo.mjs design` — עסק בטיוטה שנפתח בשלב בחירת פלטה, לוגו ותמונות.
- `node scripts/seed-owner-demo.mjs dashboard` — עסק מדומה שפורסם מקומית, עם שירותים ותורים לדוגמה.

הסקריפט פונה רק לשרת המקומי ומדפיס פרטי התחברות זמניים לחשבון הדוגמה. דרישות פרסום עמודי המשפט והתמיכה מתועדות ב־[LEGAL-RELEASE](docs/LEGAL-RELEASE.md).
