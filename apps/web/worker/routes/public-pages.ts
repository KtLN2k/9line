import { SAMPLE_BUSINESS, SAMPLE_SLUG } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { type Context, Hono } from 'hono';
import { getPublishedBusiness } from '../lib/businesses';
import { escapeHtml } from '../lib/security';
import type { AppEnv } from '../lib/types';

/**
 * /b/:slug — serve the SPA shell with per-business metadata (title, description, Open Graph, canonical).
 * Unknown / draft / suspended → same shell with 404 status + noindex. No personal data ever goes into metadata.
 */
export const publicPages = new Hono<AppEnv>();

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
    const category = he.categories[business.category];
    const title = `${business.name} · ${he.meta.bookOnline}`;
    const description = (
      business.description ?? `${category}${business.city ? ` · ${business.city}` : ''}`
    ).slice(0, 160);
    const canonical = `${origin}/b/${business.slug}`;
    head = [
      `<link rel="canonical" href="${escapeHtml(canonical)}">`,
      `<meta property="og:type" content="website">`,
      `<meta property="og:locale" content="he_IL">`,
      `<meta property="og:site_name" content="9line">`,
      `<meta property="og:title" content="${escapeHtml(title)}">`,
      `<meta property="og:description" content="${escapeHtml(description)}">`,
      `<meta property="og:url" content="${escapeHtml(canonical)}">`,
      `<meta name="twitter:card" content="summary">`,
      business.isDemo ? '<meta name="robots" content="noindex, nofollow">' : '',
    ].join('');
    return rewrite(shell, title, description, head, 200);
  }

  head = '<meta name="robots" content="noindex, nofollow">';
  return rewrite(shell, `${he.business.notFoundTitle} · 9line`, he.business.notFoundBody, head, 404);
}

function rewrite(shell: Response, title: string, description: string, headHtml: string, status: number) {
  const out = new HTMLRewriter()
    .on('title', { element: (el) => void el.setInnerContent(title) })
    .on('meta[name="description"]', { element: (el) => void el.setAttribute('content', description) })
    .on('head', { element: (el) => void el.append(headHtml, { html: true }) })
    .transform(shell);
  const headers = new Headers(out.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', status === 200 ? 'public, max-age=30' : 'no-store');
  return new Response(out.body, { status, headers });
}
