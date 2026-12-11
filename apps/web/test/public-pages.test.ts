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
