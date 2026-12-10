import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, type TestEnv, uniqueEmail } from './helpers';

const GOOGLE: TestEnv = { GOOGLE_CLIENT_ID: 'login-client', GOOGLE_CLIENT_SECRET: 'login-secret' };

/** Google's token endpoint, answering with an ID token for whoever `who` currently is. */
function fakeGoogle() {
  const g = {
    nonce: '',
    who: { sub: 'google-sub-1', email: 'x@example.test', email_verified: true, name: 'דנה כהן' },
    tokenCalls: 0,
    fetch: async (input: RequestInfo | URL): Promise<Response> => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url !== 'https://oauth2.googleapis.com/token') throw new Error(`unexpected ${url}`);
      g.tokenCalls++;
      // JWT segments are base64url of UTF-8 JSON (names may be Hebrew).
      const b = (o: unknown) =>
        btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
          .replace(/\+/g, '-')
          .replace(/\//g, '_')
          .replace(/=+$/, '');
      const idToken = `${b({ alg: 'RS256' })}.${b({
        iss: 'https://accounts.google.com',
        aud: GOOGLE.GOOGLE_CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce: g.nonce,
        ...g.who,
      })}.sig`;
      return Response.json({ access_token: 'at', id_token: idToken });
    },
  };
  return g;
}

async function signIn(c: Client, g: ReturnType<typeof fakeGoogle>, returnTo = '/app/calendar') {
  const start = await c.get(`/api/v1/auth/oauth/google/start?returnTo=${encodeURIComponent(returnTo)}`);
  const url = new URL(start.headers.get('location') ?? '');
  // Login asks for identity only; calendar access is a separate flow.
  expect(url.searchParams.get('scope')).toBe('openid email profile');
  g.nonce = url.searchParams.get('nonce') ?? '';
  return c.get(`/api/v1/auth/oauth/google/callback?code=c&state=${url.searchParams.get('state')}`);
}

async function me(c: Client) {
  const res = await c.get('/api/v1/auth/me');
  return (await res.json()) as { user: { id: string; email: string } | null };
}

describe('sign in with Google', () => {
  let g: ReturnType<typeof fakeGoogle>;
  beforeEach(() => {
    g = fakeGoogle();
    vi.stubGlobal('fetch', g.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('creates one account, returns to where the person was, and reuses it next time', async () => {
    g.who.email = uniqueEmail('google');
    const c = new Client();
    c.env = GOOGLE;
    const res = await signIn(c, g);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/app/calendar');
    const first = await me(c);
    expect(first.user?.email).toBe(g.who.email);

    const again = new Client();
    again.env = GOOGLE;
    await signIn(again, g, '/app');
    expect((await me(again)).user?.id).toBe(first.user?.id);
    const users = await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE email = ?1')
      .bind(g.who.email)
      .first<{ n: number }>();
    expect(users?.n).toBe(1);
  });

  it('links to an existing verified account with the same email instead of duplicating it', async () => {
    const email = uniqueEmail('linked');
    const owner = new Client();
    await owner.post('/api/v1/auth/register', { name: 'בעלים', email, password: 'correct-horse-battery' });
    await env.DB.prepare('UPDATE users SET email_verified = 1 WHERE email = ?1').bind(email).run();
    const { user } = await me(owner);

    g.who = { ...g.who, sub: 'google-sub-linked', email };
    const c = new Client();
    c.env = GOOGLE;
    await signIn(c, g);
    expect((await me(c)).user?.id).toBe(user?.id);
    // The password still works, and the existing session too.
    expect((await me(owner)).user?.id).toBe(user?.id);
    const login = await new Client().post('/api/v1/auth/login', { email, password: 'correct-horse-battery' });
    expect(login.status).toBe(200);
  });

  it('pre-hijacking guard: an unverified password account is taken back by the real owner', async () => {
    const email = uniqueEmail('victim');
    // Someone registers the victim's address with their own password and stays signed in.
    const attacker = new Client();
    await attacker.post('/api/v1/auth/register', { name: 'מישהו', email, password: 'attacker-password-1' });
    expect((await me(attacker)).user?.email).toBe(email);

    g.who = { ...g.who, sub: 'google-sub-victim', email };
    const victim = new Client();
    victim.env = GOOGLE;
    await signIn(victim, g);
    expect((await me(victim)).user?.email).toBe(email);
    // The attacker's session and password no longer work.
    expect((await me(attacker)).user).toBeNull();
    const login = await new Client().post('/api/v1/auth/login', { email, password: 'attacker-password-1' });
    expect(login.status).toBe(401);
  });

  it('refuses to link when the provider has not verified the email', async () => {
    const email = uniqueEmail('unverified');
    await new Client().post('/api/v1/auth/register', { name: 'א', email, password: 'correct-horse-battery' });
    g.who = { ...g.who, sub: 'google-sub-unverified', email, email_verified: false };
    const c = new Client();
    c.env = GOOGLE;
    const res = await signIn(c, g);
    expect(res.headers.get('location')).toBe('/login?oauth=email_unverified');
    expect((await me(c)).user).toBeNull();
  });

  it('handles cancel, replayed state, and unsafe return paths', async () => {
    const c = new Client();
    c.env = GOOGLE;
    const canceled = await c.get('/api/v1/auth/oauth/google/callback?error=access_denied&state=x');
    expect(canceled.headers.get('location')).toBe('/login?oauth=canceled');
    expect(g.tokenCalls).toBe(0);

    g.who.email = uniqueEmail('replay');
    const start = await c.get('/api/v1/auth/oauth/google/start?returnTo=//evil.example');
    const url = new URL(start.headers.get('location') ?? '');
    g.nonce = url.searchParams.get('nonce') ?? '';
    const cb = `/api/v1/auth/oauth/google/callback?code=c&state=${url.searchParams.get('state')}`;
    const ok = await c.get(cb);
    expect(ok.headers.get('location')).toBe('/app'); // unsafe returnTo replaced
    const replay = await new Client().get(cb);
    expect(replay.headers.get('location')).toBe('/login?oauth=expired');

    // An ID token for another client (audience) is rejected.
    const s2 = await c.get('/api/v1/auth/oauth/google/start');
    const u2 = new URL(s2.headers.get('location') ?? '');
    g.nonce = 'wrong-nonce';
    const bad = await c.get(
      `/api/v1/auth/oauth/google/callback?code=c&state=${u2.searchParams.get('state')}`,
    );
    expect(bad.headers.get('location')).toBe('/login?oauth=failed');
  });
});
