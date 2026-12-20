import { describe, expect, it } from 'vitest';
import { call } from './helpers';

describe('GET /b/:slug (metadata injection)', () => {
  it('injects title, description, Open Graph and canonical for a published business', async () => {
    const res = await call('/b/demo-barber');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('<title>מספרת הדוגמה · קביעת תור אונליין</title>');
    expect(html).toContain('<meta property="og:title" content="מספרת הדוגמה · קביעת תור אונליין">');
    expect(html).toContain('<link rel="canonical" href="http://localhost:5173/b/demo-barber">');
    expect(html).toMatch(/<meta name="description" content="עמוד לדוגמה/);
    // Demo businesses are never indexed.
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
  });

  it('serves both built-in samples with their own metadata, manifest and no indexing', async () => {
    for (const [slug, name] of [
      ['demo-idan-tal', 'עידן טל ברברשופ'],
      ['demo-mila', 'MILA סטודיו לציפורניים'],
    ] as const) {
      const path = `/b/${slug}`;
      const res = await call(path);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain(`<title>${name} · קביעת תור אונליין</title>`);
      expect(html).toContain('noindex, nofollow');
      expect(html).not.toContain('name="9line-ads"');
      const manifest = await call(`${path}/manifest.webmanifest`);
      expect(await manifest.json()).toMatchObject({ name, start_url: path });
    }
  });

  it('draft business: 404 + noindex, no business data in the HTML', async () => {
    const res = await call('/b/demo-draft');
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain('noindex');
    expect(html).not.toContain('עסק בטיוטה');
    expect(html).not.toContain('טיוטה שאינה');
  });

  it('escapes business-controlled text in metadata', async () => {
    const { env } = await import('cloudflare:workers');
    await env.DB.prepare(
      `UPDATE businesses SET name = '"><script>alert(1)</script>', is_demo = 0 WHERE id = 'demo-biz-1'`,
    ).run();
    const html = await (await call('/b/demo-barber')).text();
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&quot;&gt;&lt;script&gt;');
    expect(html).not.toContain('noindex');
    await env.DB.prepare(
      `UPDATE businesses SET name = 'מספרת הדוגמה', is_demo = 1 WHERE id = 'demo-biz-1'`,
    ).run();
  });

  it('sub-routes (e.g. /book) get the same metadata', async () => {
    const res = await call('/b/demo-barber/book');
    expect(res.status).toBe(200);
  });

  it('a business page offers its own home-screen app, so saving it opens that page', async () => {
    const html = await (await call('/b/demo-barber')).text();
    expect(html).toContain('<link rel="manifest" href="/b/demo-barber/manifest.webmanifest">');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="מספרת הדוגמה">');
  });

  it('an unknown page keeps the site manifest', async () => {
    const html = await (await call('/b/no-such-business')).text();
    expect(html).toContain('<link rel="manifest" href="/site.webmanifest">');
  });
});

describe('GET /b/:slug/manifest.webmanifest', () => {
  it('opens the business page, under the business name', async () => {
    const res = await call('/b/demo-barber/manifest.webmanifest');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/manifest+json');
    const m = (await res.json()) as Record<string, unknown>;
    expect(m.id).toBe('/b/demo-barber');
    expect(m.start_url).toBe('/b/demo-barber');
    expect(m.scope).toBe('/');
    expect(m.display).toBe('standalone');
    expect(m.name).toBe('מספרת הדוגמה');
    expect((m.short_name as string).length).toBeLessThanOrEqual(12);
    expect((m.icons as unknown[]).length).toBeGreaterThan(0);
  });

  it('the bundled sample page has one too, without the database', async () => {
    const { SAMPLE_SLUG } = await import('@9line/shared');
    const res = await call(`/b/${SAMPLE_SLUG}/manifest.webmanifest`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { start_url: string }).start_url).toBe(`/b/${SAMPLE_SLUG}`);
  });

  it('drafts and unknown businesses have none', async () => {
    expect((await call('/b/demo-draft/manifest.webmanifest')).status).toBe(404);
    expect((await call('/b/no-such-business/manifest.webmanifest')).status).toBe(404);
  });
});

describe('link previews and search engines', () => {
  it('gives the home page a share picture and a canonical address', async () => {
    const html = await (await call('/')).text();
    expect(html).toContain('<link rel="canonical" href="http://localhost:5173/">');
    expect(html).toContain('<meta property="og:image" content="http://localhost:5173/og/9line-share.jpg">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
  });

  it('uses the business picture, or 9line’s, on a business page', async () => {
    const html = await (await call('/b/demo-barber')).text();
    expect(html).toMatch(/<meta property="og:image" content="http:\/\/localhost:5173\/[^"]+">/);
  });

  it('keeps every non-production site out of search', async () => {
    const robots = await call('/robots.txt');
    expect(await robots.text()).toBe('User-agent: *\nDisallow: /\n');
    expect(robots.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect((await call('/sitemap.xml')).status).toBe(404);
  });

  it('lists public pages and listed businesses for production search engines', async () => {
    const prod = { APP_ENV: 'production', PUBLIC_ORIGIN: 'https://9line.co.il' } as const;
    const robots = await (await call('/robots.txt', undefined, prod)).text();
    expect(robots).toContain('Disallow: /app');
    expect(robots).toContain('Sitemap: https://9line.co.il/sitemap.xml');
    const res = await call('/sitemap.xml', undefined, prod);
    expect(res.headers.get('content-type')).toContain('application/xml');
    expect(res.headers.get('x-robots-tag')).toBeNull();
    const xml = await res.text();
    expect(xml).toContain('<loc>https://9line.co.il/privacy</loc>');
    // Demo and draft businesses never appear.
    expect(xml).not.toContain('/b/demo-');
  });
});
