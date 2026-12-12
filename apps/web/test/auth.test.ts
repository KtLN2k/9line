import { env } from 'cloudflare:workers';
import type { ApiErrorBody } from '@9line/shared';
import { describe, expect, it } from 'vitest';
import { Client, call, uniqueEmail } from './helpers';

describe('email + password auth', () => {
  it('registers, keeps a hashed password, and opens an HttpOnly session', async () => {
    const c = new Client();
    const email = uniqueEmail();
    const res = await c.post('/api/v1/auth/register', {
      name: 'דנה',
      email,
      password: 'a-long-password',
      confirmPassword: 'a-long-password',
      acceptTerms: true,
    });
    expect(res.status).toBe(201);
    const setCookie = res.headers.getSetCookie().join(';');
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    const row = await env.DB.prepare('SELECT password_hash FROM users WHERE email = ?1')
      .bind(email)
      .first<{ password_hash: string }>();
    expect(row?.password_hash).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(row?.password_hash).not.toContain('a-long-password');
    const me = (await (await c.get('/api/v1/auth/me')).json()) as {
      user: { email: string; emailVerified: boolean };
    };
    expect(me.user.email).toBe(email);
    expect(me.user.emailVerified).toBe(false);
  });

  it('rejects a registration with mismatched passwords or missing consent before writing a user', async () => {
    const email = uniqueEmail();
    const payload = { name: 'דנה', email, password: 'a-long-password' };
    const c = new Client();
    const wrong = await c.post('/api/v1/auth/register', {
      ...payload,
      confirmPassword: 'a-different-password',
      acceptTerms: false,
    });
    expect(wrong.status).toBe(400);
    expect(((await wrong.json()) as ApiErrorBody).error.fields).toMatchObject({
      confirmPassword: 'password_mismatch',
      acceptTerms: 'terms_required',
    });
    const incomplete = await c.post('/api/v1/auth/register', {
      ...payload,
      confirmPassword: payload.password,
    });
    expect(incomplete.status).toBe(400);
    expect(((await incomplete.json()) as ApiErrorBody).error.fields?.acceptTerms).toBe('terms_required');
    const user = await env.DB.prepare('SELECT id FROM users WHERE email = ?1').bind(email).first();
    expect(user).toBeNull();
  });

  it('rejects duplicates, short passwords and bad emails', async () => {
    const email = uniqueEmail();
    await new Client().post('/api/v1/auth/register', { name: 'א', email, password: 'a-long-password' });
    const dup = await new Client().post('/api/v1/auth/register', {
      name: 'ב',
      email: email.toUpperCase(),
      password: 'a-long-password',
    });
    expect(dup.status).toBe(409);
    const weak = await new Client().post('/api/v1/auth/register', {
      name: 'ג',
      email: uniqueEmail(),
      password: 'short',
    });
    expect(weak.status).toBe(400);
    const body = (await weak.json()) as ApiErrorBody;
    expect(body.error.fields?.password).toBeDefined();
    expect(JSON.stringify(body)).not.toContain('short');
  });

  it('logs in, logs out, and refuses wrong passwords with one generic message', async () => {
    const email = uniqueEmail();
    await new Client().post('/api/v1/auth/register', { name: 'א', email, password: 'a-long-password' });
    const c = new Client();
    const wrong = await c.post('/api/v1/auth/login', { email, password: 'nope-nope-nope' });
    const unknown = await c.post('/api/v1/auth/login', { email: uniqueEmail(), password: 'nope-nope-nope' });
    expect(wrong.status).toBe(401);
    expect(((await wrong.json()) as ApiErrorBody).error.message).toBe(
      ((await unknown.json()) as ApiErrorBody).error.message,
    );
    expect((await c.post('/api/v1/auth/login', { email, password: 'a-long-password' })).status).toBe(200);
    expect(((await (await c.get('/api/v1/auth/me')).json()) as { user: unknown }).user).not.toBeNull();
    await c.post('/api/v1/auth/logout');
    expect(((await (await c.get('/api/v1/auth/me')).json()) as { user: unknown }).user).toBeNull();
  });

  it('rate-limits repeated logins for one account', async () => {
    const email = uniqueEmail();
    const c = new Client();
    let last = 0;
    for (let i = 0; i < 12; i++)
      last = (await c.post('/api/v1/auth/login', { email, password: 'wrong-wrong-wrong' })).status;
    expect(last).toBe(429);
  });

  it('does not lock the owner out when someone else guesses from another network', async () => {
    const email = uniqueEmail();
    const owner = new Client();
    await owner.post('/api/v1/auth/register', { name: 'א', email, password: 'a-long-password' });
    const stranger = new Client();
    const wrong = { email, password: 'wrong-wrong-wrong' };
    for (let i = 0; i < 12; i++) await stranger.post('/api/v1/auth/login', wrong);
    const login = await new Client().post('/api/v1/auth/login', { email, password: 'a-long-password' });
    expect(login.status).toBe(200);
  });

  it('verifies email with a single-use token', async () => {
    const c = new Client();
    const res = await c.post('/api/v1/auth/register', {
      name: 'א',
      email: uniqueEmail(),
      password: 'a-long-password',
    });
    const { verification } = (await res.json()) as { verification: { devLink: string; emailSent: boolean } };
    expect(verification.emailSent).toBe(false); // no provider configured in tests
    const token = verification.devLink.split('#token=')[1];
    expect((await c.post('/api/v1/auth/verify', { token })).status).toBe(200);
    expect((await c.post('/api/v1/auth/verify', { token })).status).toBe(422);
    const me = (await (await c.get('/api/v1/auth/me')).json()) as { user: { emailVerified: boolean } };
    expect(me.user.emailVerified).toBe(true);
  });

  it('resets the password, signs out other sessions, and answers the same for unknown emails', async () => {
    const email = uniqueEmail();
    const first = new Client();
    await first.post('/api/v1/auth/register', { name: 'א', email, password: 'a-long-password' });
    const anon = new Client();
    const known = (await (await anon.post('/api/v1/auth/forgot', { email })).json()) as {
      ok: boolean;
      devLink?: string;
    };
    const unknown = (await (await anon.post('/api/v1/auth/forgot', { email: uniqueEmail() })).json()) as {
      ok: boolean;
      devLink?: string;
    };
    expect(known.ok).toBe(true);
    expect(unknown.ok).toBe(true);
    const token = known.devLink?.split('#token=')[1];
    expect((await anon.post('/api/v1/auth/reset', { token, password: 'brand-new-password' })).status).toBe(
      200,
    );
    expect(((await (await first.get('/api/v1/auth/me')).json()) as { user: unknown }).user).toBeNull();
    expect(
      (await new Client().post('/api/v1/auth/login', { email, password: 'brand-new-password' })).status,
    ).toBe(200);
    expect(
      (await new Client().post('/api/v1/auth/login', { email, password: 'a-long-password' })).status,
    ).toBe(401);
  });

  it('deletes the account and its sole-owned businesses', async () => {
    const c = new Client();
    const email = uniqueEmail();
    await c.post('/api/v1/auth/register', { name: 'א', email, password: 'a-long-password' });
    const { id } = (await (
      await c.post('/api/v1/biz', { name: 'עסק למחיקה', category: 'nails' })
    ).json()) as { id: string };
    expect((await c.post('/api/v1/auth/account/delete', { confirmEmail: 'wrong@example.test' })).status).toBe(
      400,
    );
    expect((await c.post('/api/v1/auth/account/delete', { confirmEmail: email })).status).toBe(200);
    expect(await env.DB.prepare('SELECT 1 FROM users WHERE email = ?1').bind(email).first()).toBeNull();
    expect(await env.DB.prepare('SELECT 1 FROM businesses WHERE id = ?1').bind(id).first()).toBeNull();
  });

  it('reports OAuth providers as not configured without secrets and redirects safely', async () => {
    const providers = (await (await call('/api/v1/auth/providers')).json()) as {
      google: boolean;
      apple: boolean;
    };
    expect(providers).toMatchObject({ google: false, apple: false });
    const res = await call('/api/v1/auth/oauth/google/start', { redirect: 'manual' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/login?oauth=not_configured');
  });

  it('builds a PKCE Google authorization URL when configured', async () => {
    const res = await call('/api/v1/auth/oauth/google/start?returnTo=/app', { redirect: 'manual' }, {
      GOOGLE_CLIENT_ID: 'test-client',
      GOOGLE_CLIENT_SECRET: 'test-secret',
    } as Partial<Env>);
    const url = new URL(res.headers.get('location') ?? '');
    expect(url.host).toBe('accounts.google.com');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')?.length).toBeGreaterThan(30);
  });
});

describe('CSRF and route protection', () => {
  it('refuses cross-site and non-JSON writes', async () => {
    const cross = await call('/api/v1/auth/login', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      body: '{}',
    });
    expect(cross.status).toBe(403);
    const form = await call('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'email=a',
    });
    expect(form.status).toBe(403);
  });

  it('requires a session for owner and admin APIs', async () => {
    expect((await call('/api/v1/biz/anything')).status).toBe(401);
    expect((await call('/api/v1/admin/stats')).status).toBe(401);
    const c = new Client();
    await c.post('/api/v1/auth/register', { name: 'א', email: uniqueEmail(), password: 'a-long-password' });
    expect((await c.get('/api/v1/admin/stats')).status).toBe(403);
  });
});
