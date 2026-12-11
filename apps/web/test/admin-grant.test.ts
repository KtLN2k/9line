import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { listedAdmin } from '../worker/lib/session';
import { Client, uniqueEmail } from './helpers';

async function register(email: string) {
  const c = new Client();
  const res = await c.post('/api/v1/auth/register', { name: 'מנהל', email, password: 'a-long-password' });
  expect(res.status).toBe(201);
  return c;
}

async function role(email: string) {
  return env.DB.prepare('SELECT id, is_super_admin AS a FROM users WHERE email = ?1')
    .bind(email)
    .first<{ id: string; a: number }>();
}

describe('platform admin from SUPER_ADMIN_EMAILS', () => {
  it('matches whole addresses only, ignoring case and spaces', () => {
    expect(listedAdmin(' Boss@Example.test , other@example.test', 'boss@example.test')).toBe(true);
    expect(listedAdmin('boss@example.test', 'xboss@example.test')).toBe(false);
    expect(listedAdmin('boss@example.test', 'boss@example.test.evil')).toBe(false);
    expect(listedAdmin('', 'boss@example.test')).toBe(false);
    expect(listedAdmin(undefined, 'boss@example.test')).toBe(false);
    expect(listedAdmin(',,', '')).toBe(false);
  });

  it('waits for a verified email, then grants the role once, with an audit entry', async () => {
    const email = uniqueEmail('boss');
    const c = await register(email);
    c.env = { SUPER_ADMIN_EMAILS: `someone@example.test, ${email.toUpperCase()}` };

    // Not verified yet: an address alone proves nothing, so no role and no admin API.
    expect((await c.get('/api/v1/admin/stats')).status).toBe(403);
    expect((await role(email))?.a).toBe(0);

    await env.DB.prepare('UPDATE users SET email_verified = 1 WHERE email = ?1').bind(email).run();
    const requests = await Promise.all([c.get('/api/v1/auth/me'), c.get('/api/v1/auth/me')]);
    for (const request of requests) {
      const me = (await request.json()) as { user: { isSuperAdmin: boolean } };
      expect(me.user.isSuperAdmin).toBe(true);
    }
    expect((await c.get('/api/v1/admin/stats')).status).toBe(200);
    const row = await role(email);
    expect(row?.a).toBe(1);

    await c.get('/api/v1/auth/me');
    const audit = await env.DB.prepare(
      `SELECT COUNT(*) AS n, MAX(data_json) AS data FROM audit_logs WHERE action = 'admin.grant_from_config' AND target_id = ?1`,
    )
      .bind(row?.id)
      .first<{ n: number; data: string | null }>();
    expect(audit?.n).toBe(1);
    expect(audit?.data ?? '').not.toContain('@');
  });

  it('does not grant the role if the audit write fails', async () => {
    const email = uniqueEmail('failed-grant');
    const c = await register(email);
    c.env = { SUPER_ADMIN_EMAILS: email };
    await env.DB.prepare('UPDATE users SET email_verified = 1 WHERE email = ?1').bind(email).run();
    await env.DB.prepare(
      `CREATE TRIGGER reject_config_grant_audit BEFORE INSERT ON audit_logs
       WHEN NEW.action = 'admin.grant_from_config'
       BEGIN SELECT RAISE(ABORT, 'audit write failed'); END`,
    ).run();
    try {
      expect((await c.get('/api/v1/auth/me')).status).toBe(500);
      expect((await role(email))?.a).toBe(0);
    } finally {
      await env.DB.prepare('DROP TRIGGER reject_config_grant_audit').run();
    }
  });

  it('gives nothing to accounts that are not listed, or when the list is not set', async () => {
    const email = uniqueEmail('owner');
    const c = await register(email);
    await env.DB.prepare('UPDATE users SET email_verified = 1 WHERE email = ?1').bind(email).run();
    expect((await c.get('/api/v1/admin/stats')).status).toBe(403);
    c.env = { SUPER_ADMIN_EMAILS: 'boss@example.test' };
    expect((await c.get('/api/v1/admin/stats')).status).toBe(403);
    expect((await role(email))?.a).toBe(0);
  });
});
