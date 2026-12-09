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

This repository currently contains planning and branding assets only; no application, live deployment, or advertising integration is implied. Review the master brief before implementation.

## Development (Stage 1 foundation)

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
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/ROADMAP.md](docs/ROADMAP.md), [docs/adr](docs/adr).
Nothing in this repository deploys anywhere; preview/production need Ben's approval and Cloudflare credentials.
