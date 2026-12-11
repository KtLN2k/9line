import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runScheduled } from '../worker';
import { Client, call, type TestEnv, uniqueEmail } from './helpers';

const IOS = 'capacitor://localhost';
const ANDROID = 'https://localhost';

let ipSeq = 0;
/** The iOS/Android app: a Capacitor origin, no cookies, a Bearer token it keeps itself. */
class AppClient {
  token: string | null = null;
  ip = `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;
  constructor(
    readonly origin = IOS,
    public env: TestEnv = {},
  ) {}
  async req(method: string, path: string, json?: unknown, extra: Record<string, string> = {}) {
    const h: Record<string, string> = { origin: this.origin, 'cf-connecting-ip': this.ip, ...extra };
    if (json !== undefined) h['content-type'] = 'application/json';
    if (this.token) h.authorization = `Bearer ${this.token}`;
    return call(
      path,
      { method, headers: h, body: json === undefined ? undefined : JSON.stringify(json), redirect: 'manual' },
      this.env,
    );
  }
  get = (p: string) => this.req('GET', p);
  post = (p: string, json: unknown = {}) => this.req('POST', p, json);
}

async function me(c: AppClient | Client) {
  return ((await (await c.get('/api/v1/auth/me')).json()) as { user: { id: string; email: string } | null })
    .user;
}

const b64 = (o: unknown) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

describe('app requests (Capacitor origins)', () => {
  it('answers CORS preflight for the app origins only, without credentials', async () => {
    for (const origin of [IOS, ANDROID]) {
      const res = await call('/api/v1/auth/login', {
        method: 'OPTIONS',
        headers: { origin, 'access-control-request-method': 'POST' },
      });
      expect(res.status).toBe(204);
      expect(res.headers.get('access-control-allow-origin')).toBe(origin);
      expect(res.headers.get('access-control-allow-headers')).toContain('authorization');
      expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    }
    const evil = await call('/api/v1/auth/login', {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('register and login give the app a token instead of a cookie, and the token signs it in', async () => {
    const email = uniqueEmail('app');
    const app = new AppClient();
    const reg = await app.post('/api/v1/auth/register', {
      name: 'אפליקציה',
      email,
      password: 'correct-horse-battery',
    });
    expect(reg.status).toBe(201);
    expect(reg.headers.get('access-control-allow-origin')).toBe(IOS);
    expect(reg.headers.getSetCookie()).toEqual([]);
    const { sessionToken } = (await reg.json()) as { sessionToken?: string };
    expect(sessionToken).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    app.token = sessionToken ?? null;
    expect((await me(app))?.email).toBe(email);

    const android = new AppClient(ANDROID);
    const login = await android.post('/api/v1/auth/login', { email, password: 'correct-horse-battery' });
    expect(login.status).toBe(200);
    expect(login.headers.getSetCookie()).toEqual([]);
    android.token = ((await login.json()) as { sessionToken: string }).sessionToken;
    expect((await me(android))?.email).toBe(email);

    // Sign-out ends that token only.
    expect((await android.post('/api/v1/auth/logout')).status).toBe(200);
    expect(await me(android)).toBeNull();
    expect((await me(app))?.email).toBe(email);
  });

  it('the web is unchanged: cookie, no token in the body', async () => {
    const email = uniqueEmail('web');
    const web = new Client();
    const reg = await web.post('/api/v1/auth/register', {
      name: 'ווב',
      email,
      password: 'correct-horse-battery',
    });
    expect(reg.status).toBe(201);
    expect(reg.headers.getSetCookie().join(';')).toContain('nl_session');
    expect(((await reg.json()) as { sessionToken?: string }).sessionToken).toBeUndefined();
    expect((await me(web))?.email).toBe(email);
  });

  it('never uses a cookie on an app-origin request, and still blocks foreign origins', async () => {
    const email = uniqueEmail('cookie');
    const web = new Client();
    await web.post('/api/v1/auth/register', { name: 'ווב', email, password: 'correct-horse-battery' });
    const cookie = [...web.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    // A request from the app origin carrying the web cookie is anonymous.
    const viaApp = await call('/api/v1/auth/me', { headers: { origin: IOS, cookie } });
    expect(((await viaApp.json()) as { user: unknown }).user).toBeNull();
    // Any other origin is still refused on writes.
    const evil = await web.req('POST', '/api/v1/auth/logout', {}, { origin: 'https://evil.example' });
    expect(evil.status).toBe(403);
  });

  it('accepts a Bearer token from the web origin too, and ignores a bad one', async () => {
    const email = uniqueEmail('bearer');
    const app = new AppClient();
    const reg = await app.post('/api/v1/auth/register', {
      name: 'א',
      email,
      password: 'correct-horse-battery',
    });
    const token = ((await reg.json()) as { sessionToken: string }).sessionToken;
    const ok = await call('/api/v1/auth/me', { headers: { authorization: `Bearer ${token}` } });
    expect(((await ok.json()) as { user: { email: string } }).user.email).toBe(email);
    const bad = await call('/api/v1/auth/me', {
      headers: { authorization: 'Bearer not-a-real-token-at-all' },
    });
    expect(((await bad.json()) as { user: unknown }).user).toBeNull();
  });
});

describe('sign-in from the app with Google', () => {
  afterEach(() => vi.unstubAllGlobals());
  const GOOGLE: TestEnv = { GOOGLE_CLIENT_ID: 'web-client', GOOGLE_CLIENT_SECRET: 'web-secret' };

  function fakeGoogle(who: Record<string, unknown>, aud = GOOGLE.GOOGLE_CLIENT_ID) {
    const g = { forms: [] as URLSearchParams[] };
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url !== 'https://oauth2.googleapis.com/token') throw new Error(`unexpected ${url}`);
      g.forms.push(new URLSearchParams(String(init?.body)));
      const idToken = `${b64({ alg: 'RS256' })}.${b64({
        iss: 'https://accounts.google.com',
        aud,
        exp: Math.floor(Date.now() / 1000) + 600,
        email_verified: true,
        ...who,
      })}.sig`;
      return Response.json({ access_token: 'at', id_token: idToken });
    });
    return g;
  }

  it('tells the app, and only the app, which Google web client to ask for a code', async () => {
    const app = (await (await new AppClient(IOS, GOOGLE).get('/api/v1/auth/providers')).json()) as Record<
      string,
      unknown
    >;
    expect(app).toMatchObject({ google: true, googleWebClientId: 'web-client' });
    const web = (await (await call('/api/v1/auth/providers', {}, GOOGLE)).json()) as Record<string, unknown>;
    expect(web.google).toBe(true);
    expect(web).not.toHaveProperty('googleWebClientId');
    const off = (await (await new AppClient(ANDROID).get('/api/v1/auth/providers')).json()) as Record<
      string,
      unknown
    >;
    expect(off).not.toHaveProperty('googleWebClientId');
  });

  it('redeems the server auth code and returns a session token', async () => {
    const email = uniqueEmail('g-app');
    const g = fakeGoogle({ sub: 'g-app-1', email, name: 'נועה' });
    const app = new AppClient(ANDROID, GOOGLE);
    const res = await app.post('/api/v1/auth/native/google', { code: 'server-auth-code-123' });
    expect(res.status, await res.clone().text()).toBe(200);
    const body = (await res.json()) as { sessionToken: string; user: { email: string } };
    expect(body.user.email).toBe(email);
    const form = g.forms[0];
    expect(form?.get('client_id')).toBe('web-client');
    expect(form?.get('code')).toBe('server-auth-code-123');
    expect(form?.get('redirect_uri')).toBe(`${env.PUBLIC_ORIGIN}/api/v1/auth/oauth/google/callback`);
    expect(form?.has('code_verifier')).toBe(false);
    app.token = body.sessionToken;
    expect((await me(app))?.email).toBe(email);
  });

  it('refuses web origins, unconfigured providers and ID tokens for another client', async () => {
    fakeGoogle({ sub: 'g-app-2', email: uniqueEmail('g') });
    const web = new Client();
    web.env = GOOGLE;
    expect((await web.post('/api/v1/auth/native/google', { code: 'server-auth-code-123' })).status).toBe(403);
    expect(
      (await new AppClient().post('/api/v1/auth/native/google', { code: 'server-auth-code-123' })).status,
    ).toBe(422);
    fakeGoogle({ sub: 'g-app-3', email: uniqueEmail('g') }, 'someone-elses-client');
    const res = await new AppClient(IOS, GOOGLE).post('/api/v1/auth/native/google', {
      code: 'server-auth-code-123',
    });
    expect(res.status).toBe(401);
  });
});

/** Apple from the iOS app: the bundle id is the client_id, and account deletion revokes Apple's token. */
async function appleSetup() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array((await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...pkcs8))}\n-----END PRIVATE KEY-----`;
  const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const cfg: TestEnv = {
    APPLE_CLIENT_ID: 'il.example.9line.web',
    APPLE_TEAM_ID: 'TEAM123456',
    APPLE_KEY_ID: 'KEY1234567',
    APPLE_PRIVATE_KEY: pem,
    APPLE_BUNDLE_ID: 'il.example.nineline',
    TOKEN_ENCRYPTION_KEY: key,
  };
  const a = {
    cfg,
    who: { sub: `apple-${crypto.randomUUID()}`, email: uniqueEmail('apple-app'), email_verified: 'true' },
    secretSubs: [] as string[],
    nonce: null as string | null,
    revokeStatus: 200,
    revoked: [] as { clientId: string | null; token: string | null }[],
  };
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const form = new URLSearchParams(String(init?.body));
    const p = (form.get('client_secret') ?? '').split('.')[1] ?? '';
    const claims = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))) as { sub: string };
    a.secretSubs.push(claims.sub);
    if (url === 'https://appleid.apple.com/auth/revoke') {
      a.revoked.push({ clientId: form.get('client_id'), token: form.get('token') });
      return new Response(null, { status: a.revokeStatus });
    }
    if (url !== 'https://appleid.apple.com/auth/token') throw new Error(`unexpected ${url}`);
    const idToken = `${b64({ alg: 'RS256' })}.${b64({
      iss: 'https://appleid.apple.com',
      aud: form.get('client_id'),
      exp: Math.floor(Date.now() / 1000) + 600,
      nonce: form.get('client_id') === a.cfg.APPLE_CLIENT_ID ? a.nonce : undefined,
      ...a.who,
    })}.sig`;
    return Response.json({
      access_token: 'at',
      id_token: idToken,
      refresh_token: `mock-refresh:${claims.sub}`,
    });
  });
  return a;
}

describe('sign-in from the iOS app with Apple', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers Apple sign-in only when its encryption key is valid', async () => {
    const a = await appleSetup();
    const without = { ...a.cfg, APPLE_BUNDLE_ID: undefined };
    const p1 = (await (await call('/api/v1/auth/providers', {}, without)).json()) as Record<string, boolean>;
    expect(p1).toMatchObject({ apple: true, appleNative: false });
    const p2 = (await (await call('/api/v1/auth/providers', {}, a.cfg)).json()) as Record<string, boolean>;
    expect(p2).toMatchObject({ apple: true, appleNative: true });
    for (const key of [undefined, 'invalid-key']) {
      const config = { ...a.cfg, TOKEN_ENCRYPTION_KEY: key };
      const providers = await (await call('/api/v1/auth/providers', {}, config)).json();
      expect(providers).toMatchObject({ apple: false, appleNative: false });
      const web = new Client();
      web.env = config;
      const start = await web.get('/api/v1/auth/oauth/apple/start');
      expect(start.headers.get('location')).toBe('/login?oauth=not_configured');
      expect(
        (await new AppClient(IOS, config).post('/api/v1/auth/native/apple', { code: 'apple-code-12345' })).ok,
      ).toBe(false);
    }
    expect(a.secretSubs).toEqual([]);
  });

  it('keeps one encrypted token per Apple client and revokes both after account deletion', async () => {
    const a = await appleSetup();
    const web = new Client();
    web.env = a.cfg;
    const start = await web.get('/api/v1/auth/oauth/apple/start');
    const location = start.headers.get('location');
    if (!location) throw new Error('Missing Apple authorization URL');
    const params = new URL(location).searchParams;
    a.nonce = params.get('nonce');
    const state = params.get('state');
    if (!state) throw new Error('Missing Apple authorization state');
    const callback = await web.form('/api/v1/auth/oauth/apple/callback', { code: 'apple-web-code', state });
    expect(callback.headers.get('location')).toBe('/app');

    const app = new AppClient(IOS, a.cfg);
    const res = await app.post('/api/v1/auth/native/apple', { code: 'apple-code-12345' });
    expect(res.status, await res.clone().text()).toBe(200);
    const body = (await res.json()) as { sessionToken: string; user: { id: string; email: string } };
    expect(body.user.id).toBe((await me(web))?.id);
    expect(a.secretSubs).toEqual([a.cfg.APPLE_CLIENT_ID, a.cfg.APPLE_BUNDLE_ID]);

    const rows = await env.DB.prepare(
      `SELECT t.client_id, t.refresh_token_enc FROM apple_auth_tokens t JOIN auth_accounts a ON a.id = t.auth_account_id
       WHERE a.user_id = ?1 ORDER BY t.client_id`,
    )
      .bind(body.user.id)
      .all<{ client_id: string; refresh_token_enc: string }>();
    expect(rows.results.map((row) => row.client_id)).toEqual([a.cfg.APPLE_CLIENT_ID, a.cfg.APPLE_BUNDLE_ID]);
    for (const row of rows.results) expect(row.refresh_token_enc).toMatch(/^v1\./);

    app.token = body.sessionToken;
    expect((await app.post('/api/v1/auth/account/delete', { confirmEmail: body.user.email })).status).toBe(
      200,
    );
    await vi.waitFor(() =>
      expect(a.revoked).toEqual(
        expect.arrayContaining([
          { clientId: a.cfg.APPLE_CLIENT_ID, token: `mock-refresh:${a.cfg.APPLE_CLIENT_ID}` },
          { clientId: a.cfg.APPLE_BUNDLE_ID, token: `mock-refresh:${a.cfg.APPLE_BUNDLE_ID}` },
        ]),
      ),
    );
    expect(a.revoked).toHaveLength(2);
    expect(await me(app)).toBeNull();
  });

  it('retains encrypted revocation work after a provider failure and the cron retries it once', async () => {
    const a = await appleSetup();
    const app = new AppClient(IOS, a.cfg);
    const res = await app.post('/api/v1/auth/native/apple', { code: 'apple-code-12345', name: 'מיכל לוי' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sessionToken: string; user: { name: string; email: string } };
    expect(body.user.name).toBe('מיכל לוי');
    app.token = body.sessionToken;
    a.revokeStatus = 503;

    expect((await app.post('/api/v1/auth/account/delete', { confirmEmail: body.user.email })).status).toBe(
      200,
    );
    expect(await me(app)).toBeNull();
    await vi.waitFor(() => expect(a.revoked).toHaveLength(1));
    const job = await env.DB.prepare(
      'SELECT id, refresh_token_enc, attempts FROM apple_revocations WHERE client_id = ?1',
    )
      .bind(a.cfg.APPLE_BUNDLE_ID)
      .first<{ id: string; refresh_token_enc: string; attempts: number }>();
    expect(job).toMatchObject({ refresh_token_enc: expect.stringMatching(/^v1\./), attempts: 1 });

    a.revokeStatus = 200;
    const bindings = { ...env, ...a.cfg };
    await runScheduled(bindings);
    expect(a.revoked).toHaveLength(1);
    await env.DB.prepare('UPDATE apple_revocations SET next_attempt_at = 0 WHERE id = ?1')
      .bind(job?.id)
      .run();
    await Promise.all([runScheduled(bindings), runScheduled(bindings)]);
    expect(a.revoked).toEqual([
      { clientId: a.cfg.APPLE_BUNDLE_ID, token: `mock-refresh:${a.cfg.APPLE_BUNDLE_ID}` },
      { clientId: a.cfg.APPLE_BUNDLE_ID, token: `mock-refresh:${a.cfg.APPLE_BUNDLE_ID}` },
    ]);
    expect(
      await env.DB.prepare('SELECT id FROM apple_revocations WHERE id = ?1').bind(job?.id).first(),
    ).toBeNull();
  });

  it('rejects an ID token issued to the web Services ID when the app redeems', async () => {
    const a = await appleSetup();
    vi.unstubAllGlobals();
    vi.stubGlobal('fetch', async () =>
      Response.json({
        id_token: `${b64({ alg: 'RS256' })}.${b64({
          iss: 'https://appleid.apple.com',
          aud: a.cfg.APPLE_CLIENT_ID,
          exp: Math.floor(Date.now() / 1000) + 600,
          ...a.who,
        })}.sig`,
      }),
    );
    const res = await new AppClient(IOS, a.cfg).post('/api/v1/auth/native/apple', {
      code: 'apple-code-12345',
    });
    expect(res.status).toBe(401);
  });
});

describe('push devices', () => {
  async function signedIn() {
    const app = new AppClient();
    const reg = await app.post('/api/v1/auth/register', {
      name: 'פוש',
      email: uniqueEmail('push'),
      password: 'correct-horse-battery',
    });
    app.token = ((await reg.json()) as { sessionToken: string }).sessionToken;
    const u = await me(app);
    return { app, userId: u?.id ?? '' };
  }
  const count = async (userId: string) =>
    (
      await env.DB.prepare('SELECT COUNT(*) AS n FROM push_devices WHERE user_id = ?1')
        .bind(userId)
        .first<{ n: number }>()
    )?.n;

  it('registers, moves a token to whoever signs in on that device, and removes it', async () => {
    const token = `fcm-${crypto.randomUUID()}-device-token`;
    const first = await signedIn();
    expect((await first.app.post('/api/v1/auth/push-devices', { platform: 'android', token })).status).toBe(
      200,
    );
    expect((await first.app.post('/api/v1/auth/push-devices', { platform: 'android', token })).status).toBe(
      200,
    );
    expect(await count(first.userId)).toBe(1);

    const second = await signedIn();
    await second.app.post('/api/v1/auth/push-devices', { platform: 'android', token });
    expect(await count(first.userId)).toBe(0);
    expect(await count(second.userId)).toBe(1);

    expect((await second.app.post('/api/v1/auth/push-devices/remove', { token })).status).toBe(200);
    expect(await count(second.userId)).toBe(0);
  });

  it('needs a signed-in user and a valid body, and goes with the account', async () => {
    expect(
      (await new AppClient().post('/api/v1/auth/push-devices', { platform: 'ios', token: 'x'.repeat(40) }))
        .status,
    ).toBe(401);
    const { app, userId } = await signedIn();
    expect(
      (await app.post('/api/v1/auth/push-devices', { platform: 'web', token: 'x'.repeat(40) })).status,
    ).toBe(400);
    await app.post('/api/v1/auth/push-devices', { platform: 'ios', token: `apns-${crypto.randomUUID()}` });
    const email = ((await (await app.get('/api/v1/auth/me')).json()) as { user: { email: string } }).user
      .email;
    await app.post('/api/v1/auth/account/delete', { confirmEmail: email });
    expect(await count(userId)).toBe(0);
  });

  it('replaces a rotated token and removes only the signed-out device', async () => {
    const { app, userId } = await signedIn();
    const previousToken = `fcm-${crypto.randomUUID()}`;
    const token = `fcm-${crypto.randomUUID()}`;
    const otherToken = `fcm-${crypto.randomUUID()}`;
    for (const value of [previousToken, otherToken])
      expect(
        (await app.post('/api/v1/auth/push-devices', { platform: 'android', token: value })).status,
      ).toBe(200);
    expect(
      (await app.post('/api/v1/auth/push-devices', { platform: 'android', token, previousToken })).status,
    ).toBe(200);
    expect(await count(userId)).toBe(2);

    expect((await app.post('/api/v1/auth/logout', { pushToken: token })).status).toBe(200);
    expect(await me(app)).toBeNull();
    const remaining = await env.DB.prepare('SELECT token FROM push_devices WHERE user_id = ?1')
      .bind(userId)
      .all<{ token: string }>();
    expect(remaining.results).toEqual([{ token: otherToken }]);
  });
});

describe('deep-link association files', () => {
  it('are 404 until the app ids are configured', async () => {
    expect((await call('/.well-known/apple-app-site-association')).status).toBe(404);
    expect((await call('/.well-known/assetlinks.json')).status).toBe(404);
  });

  it('list the owner-side paths for the configured apps', async () => {
    const fp = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(':');
    const cfg: TestEnv = {
      APPLE_TEAM_ID: 'TEAM123456',
      APPLE_BUNDLE_ID: 'il.example.nineline',
      ANDROID_PACKAGE_NAME: 'il.example.nineline',
      ANDROID_CERT_SHA256: `${fp}, not-a-fingerprint`,
    };
    const aasa = await call('/.well-known/apple-app-site-association', {}, cfg);
    expect(aasa.status).toBe(200);
    expect(aasa.headers.get('content-type')).toContain('application/json');
    const a = (await aasa.json()) as {
      applinks: { details: { appIDs: string[]; components: { '/': string }[] }[] };
    };
    expect(a.applinks.details[0]?.appIDs).toEqual(['TEAM123456.il.example.nineline']);
    const paths = a.applinks.details[0]?.components.map((x) => x['/']);
    expect(paths).toContain('/app/*');
    expect(paths).not.toContain('/b/*');

    const links = (await (await call('/.well-known/assetlinks.json', {}, cfg)).json()) as {
      target: { package_name: string; sha256_cert_fingerprints: string[] };
    }[];
    expect(links[0]?.target.package_name).toBe('il.example.nineline');
    expect(links[0]?.target.sha256_cert_fingerprints).toEqual([fp.toUpperCase()]);
  });
});
