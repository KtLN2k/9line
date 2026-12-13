import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { b64url, fromB64url } from '../worker/lib/crypto';
import { processOutbox } from '../worker/lib/notify';
import { encryptPayload, isPushEndpoint, vapidAuthorization } from '../worker/lib/webpush';
import { Client, localDatePlus, setupBusiness, type TestEnv } from './helpers';

const enc = new TextEncoder();

async function hmac(key: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** A browser's side of a subscription: its key pair and auth secret, and the decryption it does. */
async function browser() {
  const keys = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const uaPublic = new Uint8Array((await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer);
  const authSecret = crypto.getRandomValues(new Uint8Array(16));
  const decrypt = async (body: Uint8Array): Promise<string> => {
    const salt = body.slice(0, 16);
    const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
    expect(rs).toBe(4096);
    const idlen = body[20] as number;
    const asPublic = body.slice(21, 21 + idlen);
    const sealed = body.slice(21 + idlen);
    const as = await crypto.subtle.importKey(
      'raw',
      asPublic,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    const secret = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'ECDH', public: as } as unknown as SubtleCryptoDeriveKeyAlgorithm,
        keys.privateKey,
        256,
      ),
    );
    const prkKey = await hmac(authSecret, secret);
    const ikm = await hmac(
      prkKey,
      join(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])),
    );
    const prk = await hmac(salt, ikm);
    const cek = (
      await hmac(prk, join(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))
    ).slice(0, 16);
    const nonce = (await hmac(prk, join(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(
      0,
      12,
    );
    const key = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, sealed));
    expect(plain[plain.length - 1]).toBe(2);
    return new TextDecoder().decode(plain.slice(0, -1));
  };
  return { p256dh: b64url(uaPublic), auth: b64url(authSecret), decrypt };
}

/** A throwaway VAPID pair, in the format scripts/vapid-keys.mjs prints. */
async function vapid() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
  const pub = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  const cfg: TestEnv = {
    VAPID_PUBLIC_KEY: b64url(pub),
    VAPID_PRIVATE_KEY: jwk.d as string,
    VAPID_SUBJECT: 'mailto:owner-alerts@example.test',
  };
  return { cfg, publicKey: pair.publicKey };
}

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/test-subscription-1';

describe('browser notifications (web push)', () => {
  it('encrypts so that only the subscribed browser can read it', async () => {
    const b = await browser();
    const body = await encryptPayload(enc.encode('{"title":"תור חדש"}'), b);
    expect(await b.decrypt(body)).toBe('{"title":"תור חדש"}');
    // Fresh salt and server key every time: the same message never looks the same twice.
    const again = await encryptPayload(enc.encode('{"title":"תור חדש"}'), b);
    expect(b64url(again)).not.toBe(b64url(body));
  });

  it('signs a VAPID token for the push service the browser chose', async () => {
    const { cfg, publicKey } = await vapid();
    const header = await vapidAuthorization({ ...env, ...cfg } as typeof env, ENDPOINT, Date.UTC(2026, 0, 1));
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    expect(m).not.toBeNull();
    const [, head, claims, sig, k] = m as unknown as [string, string, string, string, string];
    expect(k).toBe(cfg.VAPID_PUBLIC_KEY);
    expect(JSON.parse(new TextDecoder().decode(fromB64url(head)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    const c = JSON.parse(new TextDecoder().decode(fromB64url(claims))) as {
      aud: string;
      exp: number;
      sub: string;
    };
    expect(c.aud).toBe('https://fcm.googleapis.com');
    expect(c.sub).toBe('mailto:owner-alerts@example.test');
    expect(c.exp - Date.UTC(2026, 0, 1) / 1000).toBeLessThanOrEqual(24 * 3600);
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      fromB64url(sig),
      enc.encode(`${head}.${claims}`),
    );
    expect(ok).toBe(true);
  });

  it('only accepts the browsers’ own push services as endpoints', () => {
    expect(isPushEndpoint(ENDPOINT)).toBe(true);
    expect(isPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(isPushEndpoint('https://web.push.apple.com/QGx')).toBe(true);
    expect(isPushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=x')).toBe(true);
    expect(isPushEndpoint('http://fcm.googleapis.com/fcm/send/x')).toBe(false);
    expect(isPushEndpoint('https://fcm.googleapis.com.evil.test/x')).toBe(false);
    expect(isPushEndpoint('https://user:pw@fcm.googleapis.com/x')).toBe(false);
    expect(isPushEndpoint('https://127.0.0.1/x')).toBe(false);
  });

  describe('delivery', () => {
    let seen: { url: string; headers: Headers; body: Uint8Array }[];
    let answer: () => Response;
    beforeEach(() => {
      seen = [];
      answer = () => new Response(null, { status: 201 });
      vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!url.startsWith('https://fcm.googleapis.com/fcm/send/'))
          throw new Error(`unexpected request ${url}`);
        // Construct a real workerd request before mocking the provider response.
        expect(new Request(url, init).redirect).toBe('manual');
        seen.push({
          url,
          headers: new Headers(init?.headers),
          body: new Uint8Array(init?.body as ArrayBuffer),
        });
        return answer();
      });
    });
    afterEach(() => vi.unstubAllGlobals());

    async function bookAsCustomer(slug: string, businessId: string, serviceId: string) {
      const [y, m, d] = localDatePlus(3).split('-').map(Number) as [number, number, number];
      const res = await new Client().post(`/api/v1/public/businesses/${slug}/bookings`, {
        serviceId,
        startsAt: Date.UTC(y, m - 1, d, 8, 0),
        name: 'נועה לקוחה',
        phone: `052-${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`,
        idempotencyKey: `k-${Math.random()}`,
        consent: true,
      });
      expect(res.status).toBe(201);
      // The request ran the queue itself without keys; make the row due again for this run.
      await new Promise((r) => setTimeout(r, 60));
      await env.DB.prepare(
        `UPDATE notification_outbox SET status = 'pending', run_at = 0, attempts = 0, last_error = NULL
          WHERE business_id = ?1 AND channel = 'push'`,
      )
        .bind(businessId)
        .run();
    }

    it('registers a browser and sends it a new booking, encrypted and signed', async () => {
      const biz = await setupBusiness('webpush-flow');
      expect((await (await biz.client.get('/api/v1/auth/web-push/key')).json()) as unknown).toEqual({
        publicKey: null,
      });
      const b = await browser();
      expect(
        (await biz.client.post('/api/v1/auth/web-push', { endpoint: 'https://evil.test/x', keys: b })).status,
      ).toBe(400);
      expect(
        (
          await biz.client.post('/api/v1/auth/web-push', {
            endpoint: ENDPOINT,
            keys: { p256dh: b.p256dh, auth: b.auth },
          })
        ).status,
      ).toBe(200);

      await bookAsCustomer(biz.slug, biz.businessId, biz.serviceId);
      const { cfg } = await vapid();
      await processOutbox({ ...env, ...cfg } as typeof env);
      expect(seen).toHaveLength(1);
      const [req] = seen;
      expect(req?.url).toBe(ENDPOINT);
      expect(req?.headers.get('content-encoding')).toBe('aes128gcm');
      expect(req?.headers.get('authorization')).toMatch(/^vapid t=.+, k=/);
      expect(req?.headers.get('topic')?.length).toBeLessThanOrEqual(32);
      const payload = JSON.parse(await b.decrypt(req?.body as Uint8Array)) as {
        title: string;
        body: string;
        path: string;
      };
      expect(payload.title).toBe('תור חדש');
      expect(payload.body).not.toContain('נועה');
      expect(payload.path).toMatch(/^\/app\/bookings\?booking=/);
      const row = await env.DB.prepare(
        `SELECT status FROM notification_outbox WHERE business_id = ?1 AND channel = 'push'`,
      )
        .bind(biz.businessId)
        .first<{ status: string }>();
      expect(row?.status).toBe('sent');
      expect(
        await env.DB.prepare("SELECT 1 FROM notification_outbox WHERE business_id = ?1 AND channel = 'email'")
          .bind(biz.businessId)
          .first(),
      ).toBeNull();
    });

    it('forgets a browser that unsubscribed, and one that was turned off', async () => {
      const biz = await setupBusiness('webpush-gone');
      const b = await browser();
      const keys = { p256dh: b.p256dh, auth: b.auth };
      expect((await biz.client.post('/api/v1/auth/web-push', { endpoint: ENDPOINT, keys })).status).toBe(200);
      await bookAsCustomer(biz.slug, biz.businessId, biz.serviceId);
      answer = () => new Response(null, { status: 410 });
      const { cfg } = await vapid();
      await processOutbox({ ...env, ...cfg } as typeof env);
      const count = () =>
        env.DB.prepare('SELECT COUNT(*) AS n FROM web_push_subscriptions WHERE endpoint = ?1')
          .bind(ENDPOINT)
          .first<{ n: number }>()
          .then((r) => r?.n);
      expect(await count()).toBe(0);

      expect((await biz.client.post('/api/v1/auth/web-push', { endpoint: ENDPOINT, keys })).status).toBe(200);
      expect(await count()).toBe(1);
      expect((await biz.client.post('/api/v1/auth/web-push/remove', { endpoint: ENDPOINT })).status).toBe(
        200,
      );
      expect(await count()).toBe(0);
    });

    it('drops the browser with the session when its owner signs out on the website', async () => {
      const biz = await setupBusiness('webpush-logout');
      const b = await browser();
      const keys = { p256dh: b.p256dh, auth: b.auth };
      expect((await biz.client.post('/api/v1/auth/web-push', { endpoint: ENDPOINT, keys })).status).toBe(200);
      expect((await biz.client.post('/api/v1/auth/logout', { pushToken: ENDPOINT })).status).toBe(200);
      const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM web_push_subscriptions WHERE endpoint = ?1')
        .bind(ENDPOINT)
        .first<{ n: number }>();
      expect(row?.n).toBe(0);
    });
  });
});
