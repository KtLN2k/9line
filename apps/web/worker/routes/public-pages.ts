import { type MediaRef, SAMPLE_BUSINESS, SAMPLE_SLUG } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { type Context, Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { adsPageCsp, adsTxt, externalAdsOn, newNonce } from '../lib/adsense';
import { getPublishedBusiness } from '../lib/businesses';
import { myBookingsViewKey } from '../lib/my-bookings-view';
import { escapeHtml } from '../lib/security';
import { sessionCookieName } from '../lib/session';
import type { AppEnv } from '../lib/types';

/**
 * /b/:slug — serve the SPA shell with per-business metadata (title, description, Open Graph, canonical).
 * Unknown / draft / suspended → same shell with 404 status + noindex. No personal data ever goes into metadata.
 */
export const publicPages = new Hono<AppEnv>();

/**
 * A business page's own web app manifest: "Add to home screen" on /b/:slug opens that business
 * page, not the owner's dashboard (the site's one manifest used to send everyone to /app).
 * Only public facts go in: the business name and its page address.
 */
publicPages.get('/b/:slug/manifest.webmanifest', async (c) => {
  const slug = c.req.param('slug');
  const business = slug === SAMPLE_SLUG ? SAMPLE_BUSINESS : await getPublishedBusiness(c.env.DB, slug);
  if (!business) return c.json({ error: 'NOT_FOUND' }, 404, { 'Cache-Control': 'no-store' });
  const page = `/b/${encodeURIComponent(business.slug)}`;
  const manifest = {
    id: page,
    name: business.name,
    short_name: business.name.length <= 12 ? business.name : business.name.slice(0, 12).trim(),
    description: `${business.name} · ${he.meta.bookOnline}`,
    lang: 'he',
    dir: 'rtl',
    start_url: page,
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
});

function mediaUrl(origin: string, m: MediaRef): string {
  return m.src ? new URL(m.src, `${origin}/`).href : `${origin}/api/v1/media/${encodeURIComponent(m.id)}`;
}

function eligibleForAds(c: Context<AppEnv>): boolean {
  return c.req.query('book') === undefined && !getCookie(c, sessionCookieName(c));
}

/** ads.txt for Google AdSense, only once the publisher id is configured. */
publicPages.get('/ads.txt', (c) => {
  const body = adsTxt(c.env);
  if (!body) return c.text('Not found', 404, { 'Cache-Control': 'no-store' });
  return c.text(body, 200, { 'Cache-Control': 'public, max-age=3600' });
});

/**
 * The home page goes through the Worker only so that, when its ads are switched on, it can carry the
 * same nonce-based policy as an ads business page. Otherwise it is the static page, unchanged.
 */
publicPages.get('/', async (c) => {
  const shell = await c.env.ASSETS.fetch(new URL('/', c.req.url));
  // An asset response's headers are immutable, and the app adds its security headers on the way
  // out, so pass on a copy rather than the response itself.
  if (!shell.ok) return new Response(shell.body, shell);
  const ads = eligibleForAds(c) ? await externalAdsOn(c.env, 'landing_page').catch(() => null) : null;
  const head = homeHead(c.env.PUBLIC_ORIGIN) + (ads ? '<meta name="9line-ads" content="on">' : '');
  const page = new Response(shell.body, shell);
  return rewrite(page, null, null, head, 200, { nonce: ads ? newNonce() : undefined });
});

/** The picture shown when a link to 9line is shared (WhatsApp, Facebook, X, LinkedIn). */
export const SHARE_IMAGE = { path: '/og/9line-share.jpg', width: 1200, height: 630 };

/** Link-preview tags for the home page, the address people share most. */
function homeHead(origin: string): string {
  const title = he.meta.siteTitle;
  const description = he.meta.siteDescription;
  return [
    `<link rel="canonical" href="${escapeHtml(`${origin}/`)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:locale" content="he_IL">`,
    `<meta property="og:site_name" content="9line">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(`${origin}/`)}">`,
    imageTags(`${origin}${SHARE_IMAGE.path}`, he.meta.shareImageAlt, SHARE_IMAGE),
  ].join('');
}

function imageTags(url: string, alt: string, size?: { width: number; height: number }): string {
  return [
    `<meta property="og:image" content="${escapeHtml(url)}">`,
    size ? `<meta property="og:image:width" content="${size.width}">` : '',
    size ? `<meta property="og:image:height" content="${size.height}">` : '',
    `<meta property="og:image:alt" content="${escapeHtml(alt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:image" content="${escapeHtml(url)}">`,
  ].join('');
}

/**
 * A private top-level document. A fetch or frame gets no view key. COOP (set by the Worker)
 * plus COEP isolates this window from openers on the site's AdSense documents, even on the
 * same origin. The service worker never caches a private navigation.
 */
publicPages.get('/my', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  if (c.req.header('Sec-Fetch-Mode') !== 'navigate' || c.req.header('Sec-Fetch-Dest') !== 'document') {
    return c.text('Open this page in a browser tab.', 403);
  }
  const shell = await c.env.ASSETS.fetch(new URL('/', c.req.url));
  if (!shell.ok) return new Response(shell.body, shell);
  const { key, cookie } = myBookingsViewKey(c);
  const headers = new Headers(shell.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  if (cookie) headers.append('Set-Cookie', cookie);
  headers.delete('ETag');
  return new HTMLRewriter()
    .on('head', {
      element: (el) => void el.append(`<meta name="9line-my-view" content="${key}">`, { html: true }),
    })
    .transform(new Response(shell.body, { status: 200, headers }));
});

publicPages.get('/b/:slug/*', (c) => renderBusinessShell(c.req.param('slug'), c));
publicPages.get('/b/:slug', (c) => renderBusinessShell(c.req.param('slug'), c));

async function renderBusinessShell(slug: string, c: Context<AppEnv>) {
  const [shell, business] = await Promise.all([
    c.env.ASSETS.fetch(new URL('/', c.req.url)),
    // The sample page ships with the app; it never touches the database.
    slug === SAMPLE_SLUG ? SAMPLE_BUSINESS : getPublishedBusiness(c.env.DB, slug),
  ]);
  const origin = c.env.PUBLIC_ORIGIN;

  let head: string;
  if (business) {
    const category = business.categoryLabel ?? he.categories[business.category];
    const title = `${business.name} · ${he.meta.bookOnline}`;
    const description = (
      business.description ?? `${category}${business.city ? ` · ${business.city}` : ''}`
    ).slice(0, 160);
    const canonical = `${origin}/b/${business.slug}`;
    const picture: MediaRef | null = business.cover ?? business.logo ?? null;
    head = [
      `<link rel="canonical" href="${escapeHtml(canonical)}">`,
      `<meta property="og:type" content="website">`,
      `<meta property="og:locale" content="he_IL">`,
      `<meta property="og:site_name" content="9line">`,
      `<meta property="og:title" content="${escapeHtml(title)}">`,
      `<meta property="og:description" content="${escapeHtml(description)}">`,
      `<meta property="og:url" content="${escapeHtml(canonical)}">`,
      // The business's own cover (or logo) when it has one, otherwise 9line's share picture.
      picture
        ? imageTags(mediaUrl(origin, picture), picture.alt || business.name)
        : imageTags(`${origin}${SHARE_IMAGE.path}`, he.meta.shareImageAlt, SHARE_IMAGE),
      business.isDemo ? '<meta name="robots" content="noindex, nofollow">' : '',
    ].join('');
    // Google ads only on a real business page, and only when every ads switch is on.
    const isBusinessView = c.req.path.replace(/\/$/, '') === `/b/${slug}`;
    const ads =
      !business.isDemo && isBusinessView && eligibleForAds(c)
        ? await externalAdsOn(c.env).catch(() => null)
        : null;
    if (ads) head += '<meta name="9line-ads" content="on">';
    return rewrite(shell, title, description, head, 200, {
      notice: {
        manifest: `/b/${encodeURIComponent(business.slug)}/manifest.webmanifest`,
        // HTMLRewriter escapes only quotes in attributes; escape the rest as the head tags do.
        homeScreenTitle: escapeHtml(business.name.slice(0, 30)),
      },
      nonce: ads ? newNonce() : undefined,
    });
  }

  head = '<meta name="robots" content="noindex, nofollow">';
  return rewrite(shell, `${he.business.notFoundTitle} · 9line`, he.business.notFoundBody, head, 404);
}

function rewrite(
  shell: Response,
  title: string | null,
  description: string | null,
  headHtml: string,
  status: number,
  { nonce, notice }: { nonce?: string; notice?: { manifest: string; homeScreenTitle: string } } = {},
) {
  let rw = new HTMLRewriter().on('head', { element: (el) => void el.append(headHtml, { html: true }) });
  if (title !== null) rw = rw.on('title', { element: (el) => void el.setInnerContent(title) });
  if (description !== null)
    rw = rw.on('meta[name="description"]', { element: (el) => void el.setAttribute('content', description) });
  if (notice)
    rw = rw
      .on('link[rel="manifest"]', { element: (el) => void el.setAttribute('href', notice.manifest) })
      .on('meta[name="apple-mobile-web-app-title"]', {
        element: (el) => void el.setAttribute('content', notice.homeScreenTitle),
      });
  // With ads on, the page runs under a nonce-based policy: the app's own scripts carry the nonce,
  // and 'strict-dynamic' lets them add the ad script.
  if (nonce) {
    const stamp = { element: (el: Element) => void el.setAttribute('nonce', nonce) };
    rw = rw.on('script', stamp).on('link[rel="modulepreload"]', stamp);
  }
  const out = rw.transform(shell);
  const headers = new Headers(out.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  // A per-response nonce must never be served from a shared cache.
  headers.set('Cache-Control', status === 200 && !nonce ? 'public, max-age=30' : 'no-store');
  if (nonce) headers.set('Content-Security-Policy', adsPageCsp(nonce));
  return new Response(out.body, { status, headers });
}
