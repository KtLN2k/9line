import { Hono } from 'hono';
import { escapeHtml } from '../lib/security';
import type { AppEnv } from '../lib/types';

/**
 * robots.txt and sitemap.xml. Only production is open to search engines: the preview site and
 * local development tell every crawler to stay away, so their test data never shows in search.
 */
export const seo = new Hono<AppEnv>();

/** Public pages worth finding in search. Everything signed-in or personal stays out. */
const STATIC_PAGES = ['/', '/search', '/privacy', '/terms', '/accessibility', '/contact'];

const PRIVATE_PATHS = [
  '/app',
  '/admin',
  '/onboarding',
  '/m/',
  '/my',
  '/api/',
  '/reset-password',
  '/verify-email',
];

/** At most this many business pages in one sitemap file (the protocol allows 50,000). */
const MAX_BUSINESSES = 10_000;

seo.get('/robots.txt', (c) => {
  const headers = { 'Cache-Control': 'public, max-age=3600' };
  if (c.env.APP_ENV !== 'production') return c.text('User-agent: *\nDisallow: /\n', 200, headers);
  const lines = [
    'User-agent: *',
    ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`),
    'Allow: /',
    '',
    `Sitemap: ${c.env.PUBLIC_ORIGIN}/sitemap.xml`,
    '',
  ];
  return c.text(lines.join('\n'), 200, headers);
});

seo.get('/sitemap.xml', async (c) => {
  if (c.env.APP_ENV !== 'production') return c.text('Not found', 404, { 'Cache-Control': 'no-store' });
  const origin = c.env.PUBLIC_ORIGIN;
  // Only businesses that chose to be listed in 9line's search, so the file is no wider a directory.
  const { results } = await c.env.DB.prepare(
    `SELECT slug, updated_at FROM businesses
      WHERE status = 'published' AND is_demo = 0 AND search_listed = 1
      ORDER BY updated_at DESC LIMIT ?1`,
  )
    .bind(MAX_BUSINESSES)
    .all<{ slug: string; updated_at: number }>();
  const url = (loc: string, lastmod?: number) => {
    const day = lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : '';
    return `<url><loc>${escapeHtml(loc)}</loc>${day}</url>`;
  };
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...STATIC_PAGES.map((p) => url(`${origin}${p}`)),
    ...results.map((b) => url(`${origin}/b/${encodeURIComponent(b.slug)}`, b.updated_at)),
    '</urlset>',
  ].join('\n');
  return c.body(body, 200, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
});
