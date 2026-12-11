# 9line as an installable web app (PWA)

Business owners can add 9line to their home screen and open it full screen, like an app. Customers can save a business page the same way, and it reopens on that business page, not on the dashboard. (Until December 2026 every page linked the one manifest, whose `start_url` is `/app`, so a saved business page opened the sign-in screen.)

## What is in place

| Part | Where |
|---|---|
| Owner manifest (dashboard, sign-in, admin): name, `start_url` `/app`, standalone, RTL/Hebrew, theme `#0b202b`, shortcuts "היום" and "יומן" | `apps/web/public/manifest.webmanifest` |
| Site manifest (home page, legal pages): `start_url` `/` | `apps/web/public/site.webmanifest` |
| A business page's own manifest: `id` and `start_url` `/b/<slug>`, the business name, 9line icons. Drafts and unknown pages get 404 | `GET /b/:slug/manifest.webmanifest` in `worker/routes/public-pages.ts` |
| Which manifest a page links to: the worker writes the business one into `/b/<slug>` HTML (with the business name as the iPhone icon title); in the app, `useRouteManifest` swaps the link on every screen change | `src/lib/manifest.ts` |
| "Save to phone" for customers on a business page: the "שמירה" tab in the phone tab bar, and a small card after 10 seconds, once per business per device, never over the booking sheet, never in an installed page or the native app | `src/components/business/SaveToPhone.tsx` |
| Icons: 192 and 512 (rounded tile), 512 maskable (with safe-zone padding), 180 for iOS | `apps/web/public/icons/` (generated from `brand/9line-favicon.svg`) |
| iOS tags: `apple-touch-icon`, `apple-mobile-web-app-*`, `viewport-fit=cover` | `apps/web/index.html` |
| Offline screen: says there is no connection, explains that nothing is kept on the device, retries, and reloads by itself when the server answers | `apps/web/public/offline.html` (+ `.css`, `.js`) |
| Service worker | `apps/web/public/sw.js` |
| Registration (production builds only, never inside an embed), install prompt, `useOnline` | `apps/web/src/lib/pwa.ts` |
| In-app notice when the connection drops, and an automatic refresh of lists when it returns | `src/components/OfflineBanner.tsx`, `src/lib/useLoad.ts` |
| "9line במסך הבית", by platform: an install button on Chromium/Android, the three Safari steps on iPhone and iPad, otherwise the browser menu | `src/components/InstallApp.tsx`, shown in Settings and in the "עוד" sheet |
| Safe areas: bottom bar, floating button, sheets, offline notice and offline screen use `env(safe-area-inset-*)` | `src/styles/index.css` |

## What the service worker stores, and what it never stores

- **Stores:** the offline screen's four files, and the build's content-hashed files under `/assets/` (JS, CSS, fonts). These are the same bytes for every visitor and contain nothing personal. They are kept to the 80 most recent entries.
- **Never stores:** anything under `/api/`, HTML pages, public business pages `/b/*`, uploaded photos, bookings, customers, or any response that needs a session. Those go to the network every time.
- **Page loads** always go to the network. Only when the network fails does the worker answer with the offline screen. Because it never serves an old page or old data, nothing stale is shown as current.
- `e2e/pwa.spec.ts` checks this: it opens private screens with the worker in control, then lists every cache entry and fails if any of them is not on the allowed list.

## Security headers

Nothing was loosened. The existing CSP (`default-src 'self'; script-src 'self'`) already allows a same-origin manifest and worker. The offline screen uses only external same-origin CSS and JS, with no inline code. `_headers` adds `Cache-Control: no-cache` for `/sw.js`, so a fixed worker reaches everyone on their next visit, and one hour for the manifest.

## Updating the worker

The worker activates as soon as it is installed. Offline-screen files live in a cache named by `VERSION` in `sw.js`. Bump `VERSION` when you change `offline.html`, `offline.css` or `offline.js`, and the old cache is deleted on activation. Build files don't need a bump, because their names change with every build.

## Checked so far, and what still needs a real device

- **Emulated Chromium (Playwright):** manifest, icons, cache contents, offline screen, recovery, the in-app notice, the iPhone install steps (Safari user agent), and axe on the offline screen.
- **Needs a physical device:**
  - Android Chrome: the install prompt and standalone launch.
  - iPhone Safari: Add to Home Screen, the standalone status bar and notch, and the safe area under the bottom bar.
  - Real airplane-mode behaviour on both.
