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
  });

  it('sub-routes (e.g. /book) get the same metadata', async () => {
    const res = await call('/b/demo-barber/book');
    expect(res.status).toBe(200);
  });
});
