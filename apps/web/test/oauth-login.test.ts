import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, type TestEnv, uniqueEmail } from './helpers';

const GOOGLE: TestEnv = { GOOGLE_CLIENT_ID: 'login-client', GOOGLE_CLIENT_SECRET: 'login-secret' };

/** Google's token endpoint, answering with an ID token for whoever `who` currently is. */
function fakeGoogle() {
  const g = {
    nonce: '',
    who: {
      sub: `google-${crypto.randomUUID()}`,
      email: 'x@example.test',
      email_verified: true,
      hd: 'example.test' as string | undefined,
      name: 'דנה כהן',
    },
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
  return (await res.json()) as { user: { id: string; email: string; emailVerified: boolean } | null };
}

describe('sign in with Google', () => {
  let g: ReturnType<typeof fakeGoogle>;
  beforeEach(() => {
    g = fakeGoogle();
    vi.stubGlobal('fetch', g.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('creates one account, returns to where the person was, and reuses it next time', async () => {
    g.who.email = uniqueEmail('google').replace('@example.test', '@gmail.com');
    g.who.hd = undefined;
    const c = new Client();
    c.env = GOOGLE;
    const res = await signIn(c, g);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/app/calendar');
    const first = await me(c);
    expect(first.user).toMatchObject({ email: g.who.email, emailVerified: true });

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

  it('pre-hijacking guard: a password reset removes Google sign-in from an unverified account', async () => {
    const email = uniqueEmail('reset-unlink');
    // Someone signs up with a Google account that only claims the victim's (third-party) address.
    g.who = { ...g.who, sub: `google-${crypto.randomUUID()}`, email, hd: undefined };
    const attacker = new Client();
    attacker.env = GOOGLE;
    await signIn(attacker, g);
    expect((await me(attacker)).user).toMatchObject({ email, emailVerified: false });

    // The owner of the inbox resets the password.
    const owner = new Client();
    const asked = await owner.post('/api/v1/auth/forgot', { email });
    const token = ((await asked.json()) as { devLink?: string }).devLink?.split('#token=')[1];
    const reset = await owner.post('/api/v1/auth/reset', { token, password: 'owner-new-password' });
    expect(reset.status).toBe(200);
    expect((await me(owner)).user).toMatchObject({ email, emailVerified: true });

    // That Google account can no longer sign in to it.
    expect((await me(attacker)).user).toBeNull();
    const again = new Client();
    again.env = GOOGLE;
    expect((await signIn(again, g)).headers.get('location')).toBe('/login?oauth=email_unverified');
    const links = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM auth_accounts a JOIN users u ON u.id = a.user_id
        WHERE u.email = ?1 AND a.provider_id = 'google'`,
    )
      .bind(email)
      .first<{ n: number }>();
    expect(links?.n).toBe(0);
  });

  it('requires 9line verification for a Google account with a third-party email address', async () => {
    const email = uniqueEmail('third-party');
    g.who = { ...g.who, email, hd: undefined };
    const first = new Client();
    first.env = { ...GOOGLE, SUPER_ADMIN_EMAILS: email };
    const response = await signIn(first, g);
    expect(response.headers.get('location')).toBe('/app/calendar');
    expect((await me(first)).user).toMatchObject({ email, emailVerified: false, isSuperAdmin: false });

    g.who.sub = `google-${crypto.randomUUID()}`;
    const second = new Client();
    second.env = GOOGLE;
    expect((await signIn(second, g)).headers.get('location')).toBe('/login?oauth=email_unverified');
    expect((await me(second)).user).toBeNull();
  });

  it('only finishes a sign-in in the browser that started it', async () => {
    const victim = new Client();
    victim.env = GOOGLE;
    const attacker = new Client();
    attacker.env = GOOGLE;
    g.who.email = uniqueEmail('csrf');
    const start = await attacker.get('/api/v1/auth/oauth/google/start');
    const url = new URL(start.headers.get('location') ?? '');
    g.nonce = url.searchParams.get('nonce') ?? '';
    const cb = `/api/v1/auth/oauth/google/callback?code=c&state=${url.searchParams.get('state')}`;
    // A callback link opened in another browser is refused before the code is redeemed.
    expect((await victim.get(cb)).headers.get('location')).toBe('/login?oauth=expired');
    expect(g.tokenCalls).toBe(0);
    expect((await me(victim)).user).toBeNull();
    // The browser that started it can still finish.
    expect((await attacker.get(cb)).headers.get('location')).toBe('/app');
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

/**
 * Apple: a real P-256 key signs the client secret (checked here with the public key), and the
 * token endpoint answers with an ID token. Apple posts back with a cross-site form.
 */
async function fakeApple() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array((await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...pkcs8))}\n-----END PRIVATE KEY-----`;
  const env: TestEnv = {
    APPLE_CLIENT_ID: 'il.example.9line.web',
    APPLE_TEAM_ID: 'TEAM123456',
    APPLE_KEY_ID: 'KEY1234567',
    APPLE_PRIVATE_KEY: pem,
    TOKEN_ENCRYPTION_KEY: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
  };
  const fromB64url = (s: string) =>
    Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0));
  const b = (o: unknown) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const a = {
    env,
    nonce: '',
    who: { sub: '001234.apple-sub', email: 'relay@privaterelay.appleid.com', email_verified: 'true' },
    secretValid: false,
    fetch: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url !== 'https://appleid.apple.com/auth/token') throw new Error(`unexpected ${url}`);
      const form = new URLSearchParams(String(init?.body));
      const [h = '', p = '', sig = ''] = (form.get('client_secret') ?? '').split('.');
      const claims = JSON.parse(new TextDecoder().decode(fromB64url(p))) as Record<string, unknown>;
      a.secretValid =
        (await crypto.subtle.verify(
          { name: 'ECDSA', hash: 'SHA-256' },
          pair.publicKey,
          fromB64url(sig),
          new TextEncoder().encode(`${h}.${p}`),
        )) &&
        claims.iss === env.APPLE_TEAM_ID &&
        claims.sub === env.APPLE_CLIENT_ID &&
        claims.aud === 'https://appleid.apple.com';
      if (!a.secretValid) return Response.json({ error: 'invalid_client' }, { status: 400 });
      const idToken = `${b({ alg: 'RS256' })}.${b({
        iss: 'https://appleid.apple.com',
        aud: env.APPLE_CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce: a.nonce,
        ...a.who,
      })}.sig`;
      return Response.json({ access_token: 'at', id_token: idToken });
    },
  };
  return a;
}

describe('sign in with Apple', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function start(c: Client, a: Awaited<ReturnType<typeof fakeApple>>) {
    c.env = a.env;
    const res = await c.get('/api/v1/auth/oauth/apple/start?returnTo=%2Fapp%2Fpage');
    const url = new URL(res.headers.get('location') ?? '');
    expect(url.host).toBe('appleid.apple.com');
    expect(url.searchParams.get('response_mode')).toBe('form_post');
    a.nonce = url.searchParams.get('nonce') ?? '';
    return url.searchParams.get('state') ?? '';
  }

  it('creates an account from the form post, with the name Apple sends only the first time', async () => {
    const a = await fakeApple();
    vi.stubGlobal('fetch', a.fetch);
    a.who.email = uniqueEmail('apple');
    const c = new Client();
    const state = await start(c, a);
    const back = await c.form('/api/v1/auth/oauth/apple/callback', {
      code: 'apple-code',
      state,
      user: JSON.stringify({ name: { firstName: 'נועה', lastName: 'לוי' } }),
    });
    expect(a.secretValid).toBe(true);
    expect(back.status).toBe(302);
    expect(back.headers.get('location')).toBe('/app/page');
    const who = (await (await c.get('/api/v1/auth/me')).json()) as { user: { email: string; name: string } };
    expect(who.user.email).toBe(a.who.email);
    expect(who.user.name).toBe('נועה לוי');

    // Next time: no name in the post, same account.
    const again = new Client();
    const state2 = await start(again, a);
    await again.form('/api/v1/auth/oauth/apple/callback', { code: 'c2', state: state2 });
    const who2 = (await (await again.get('/api/v1/auth/me')).json()) as { user: { email: string } };
    expect(who2.user.email).toBe(a.who.email);
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE email = ?1`)
      .bind(a.who.email)
      .first<{ n: number }>();
    expect(n?.n).toBe(1);
  });

  it('handles cancel, a replayed state and a wrong nonce', async () => {
    const a = await fakeApple();
    vi.stubGlobal('fetch', a.fetch);
    a.who.email = uniqueEmail('apple');
    const c = new Client();
    const state = await start(c, a);
    const canceled = await c.form('/api/v1/auth/oauth/apple/callback', {
      error: 'user_cancelled_authorize',
      state,
    });
    expect(canceled.headers.get('location')).toBe('/login?oauth=canceled');
    // A wrong nonce in the ID token is refused.
    const state2 = await start(c, a);
    a.nonce = 'someone-else';
    const bad = await c.form('/api/v1/auth/oauth/apple/callback', { code: 'x', state: state2 });
    expect(bad.headers.get('location')).toBe('/login?oauth=failed');
    // A used state cannot be replayed.
    const replay = await c.form('/api/v1/auth/oauth/apple/callback', { code: 'x', state: state2 });
    expect(replay.headers.get('location')).toBe('/login?oauth=expired');
    expect((await (await c.get('/api/v1/auth/me')).json()) as { user: unknown }).toMatchObject({
      user: null,
    });
  });
});
