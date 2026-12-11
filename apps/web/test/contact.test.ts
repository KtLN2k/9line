import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { Client, uniqueEmail } from './helpers';

describe('support requests', () => {
  it('saves a request with its topic and keeps the inbox restricted to platform admins', async () => {
    const visitor = new Client();
    const email = uniqueEmail('contact');
    const submitted = await visitor.post('/api/v1/contact', {
      email: ` ${email.toUpperCase()} `,
      topic: 'accessibility',
      message: 'כפתור בחירת מועד אינו נגיש במקלדת.',
    });
    expect(submitted.status).toBe(201);
    const { reference } = (await submitted.json()) as { reference: string };
    expect(reference).toBeTruthy();
    expect((await visitor.get('/api/v1/admin/contact')).status).toBe(401);

    const owner = new Client();
    const adminEmail = uniqueEmail('operator');
    expect(
      (
        await owner.post('/api/v1/auth/register', {
          email: adminEmail,
          password: 'local-test-password',
          name: 'מנהל בדיקה',
        })
      ).status,
    ).toBe(201);
    expect((await owner.get('/api/v1/admin/contact')).status).toBe(403);
    expect((await owner.post(`/api/v1/admin/contact/${reference}/resolve`)).status).toBe(403);

    await env.DB.prepare('UPDATE users SET is_super_admin = 1 WHERE email = ?1').bind(adminEmail).run();
    const inbox = await owner.get('/api/v1/admin/contact');
    expect(inbox.status).toBe(200);
    expect(inbox.headers.get('cache-control')).toBe('no-store');
    expect(await inbox.json()).toMatchObject({
      requests: expect.arrayContaining([
        expect.objectContaining({ id: reference, email, topic: 'accessibility', resolvedAt: null }),
      ]),
    });
    expect((await owner.post(`/api/v1/admin/contact/${reference}/resolve`)).status).toBe(200);
    expect(
      await env.DB.prepare('SELECT resolved_at FROM contact_requests WHERE id = ?1').bind(reference).first(),
    ).toMatchObject({ resolved_at: expect.any(Number) });
  });

  it('validates submissions and rate-limits repeated requests', async () => {
    const visitor = new Client();
    expect(
      (await visitor.post('/api/v1/contact', { topic: 'unknown', email: 'wrong', message: 'short' })).status,
    ).toBe(400);
    const payload = {
      topic: 'technical',
      email: 'support@example.test',
      message: 'פניית בדיקה ארוכה מספיק.',
    };
    for (let i = 0; i < 5; i++) expect((await visitor.post('/api/v1/contact', payload)).status).toBe(201);
    expect((await visitor.post('/api/v1/contact', payload)).status).toBe(429);
  });
});
