import { env } from 'cloudflare:workers';
import { formatTime } from '@9line/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fromB64url } from '../worker/lib/crypto';
import { ownerPushText, processOutbox } from '../worker/lib/notify';
import { resetPushTokenCache } from '../worker/lib/push';
import { Client, localDatePlus, setupBusiness, type TestEnv } from './helpers';

const iosToken = () =>
  [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
const ANDROID_TOKEN = `fcm-${'x'.repeat(40)}`;

function pem(der: ArrayBuffer): string {
  const b64 = btoa(String.fromCharCode(...new Uint8Array(der)));
  return `-----BEGIN PRIVATE KEY-----\n${b64.replace(/.{64}/g, '$&\n')}\n-----END PRIVATE KEY-----\n`;
}

/** Throwaway keys, standing in for the Apple .p8 key and the Firebase service account. */
async function pushConfig() {
  const ec = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const rsa = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const cfg: TestEnv = {
    APPLE_TEAM_ID: 'TEAM123456',
    APPLE_BUNDLE_ID: 'il.example.nineline',
    APNS_KEY_ID: 'KEY1234567',
    APNS_PRIVATE_KEY: pem((await crypto.subtle.exportKey('pkcs8', ec.privateKey)) as ArrayBuffer),
    FCM_SERVICE_ACCOUNT: JSON.stringify({
      type: 'service_account',
      project_id: 'nineline-test',
      private_key_id: 'kid-1',
      client_email: 'sender@nineline-test.iam.gserviceaccount.test',
      // Service account files keep the key's line breaks escaped.
      private_key: pem((await crypto.subtle.exportKey('pkcs8', rsa.privateKey)) as ArrayBuffer).replace(
        /\n/g,
        '\\n',
      ),
    }),
  };
  return { cfg, ecPublic: ec.publicKey, rsaPublic: rsa.publicKey };
}

interface Seen {
  url: string;
  headers: Headers;
  body: string;
}

/** Stand-in for APNs, Google's token endpoint and FCM. `apns` and `fcm` script the answers. */
class FakePush {
  seen: Seen[] = [];
  apns: Response[] = [];
  fcm: Response[] = [];
  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const body = init?.body instanceof URLSearchParams ? init.body.toString() : String(init?.body ?? '');
    this.seen.push({ url, headers: new Headers(init?.headers), body });
    if (
      url.startsWith('https://api.push.apple.com/') ||
      url.startsWith('https://api.sandbox.push.apple.com/')
    )
      return this.apns.shift() ?? new Response(null, { status: 200 });
    if (url === 'https://oauth2.googleapis.com/token')
      return Response.json({ access_token: 'ya29.test', expires_in: 3599 });
    if (url.startsWith('https://fcm.googleapis.com/'))
      return this.fcm.shift() ?? Response.json({ name: 'projects/nineline-test/messages/1' });
    throw new Error(`unexpected request ${url}`);
  };
  to(prefix: string) {
    return this.seen.filter((s) => s.url.startsWith(prefix));
  }
}

const devices = (userEmail: string) =>
  env.DB.prepare(
    'SELECT pd.platform, pd.token FROM push_devices pd JOIN users u ON u.id = pd.user_id WHERE u.email = ?1 ORDER BY pd.platform',
  )
    .bind(userEmail)
    .all<{ platform: string; token: string }>()
    .then((r) => r.results);

const pushRows = (businessId: string) =>
  env.DB.prepare(
    `SELECT id, template, status, last_error, payload_json FROM notification_outbox WHERE business_id = ?1 AND channel = 'push' ORDER BY created_at`,
  )
    .bind(businessId)
    .all<{ id: string; template: string; status: string; last_error: string | null; payload_json: string }>()
    .then((r) => r.results);

async function settle() {
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 20));
    const left = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM notification_outbox WHERE status = 'sending'`,
    ).first<{ n: number }>();
    if (!left?.n) return;
  }
}

/** The request's own queue run had no push keys; make the rows due again for the test's run. */
async function requeue(businessId: string) {
  await settle();
  await env.DB.prepare(
    `UPDATE notification_outbox SET status = 'pending', run_at = 0, attempts = 0, last_error = NULL
      WHERE business_id = ?1 AND channel = 'push'`,
  )
    .bind(businessId)
    .run();
}

async function customerBooks(biz: Awaited<ReturnType<typeof setupBusiness>>, daysAhead = 3) {
  const [y, m, d] = localDatePlus(daysAhead).split('-').map(Number) as [number, number, number];
  const res = await new Client().post(`/api/v1/public/businesses/${biz.slug}/bookings`, {
    serviceId: biz.serviceId,
    startsAt: Date.UTC(y, m - 1, d, 8, 0),
    name: 'נועה לקוחה',
    phone: `052-${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`,
    idempotencyKey: `k-${Math.random()}`,
    consent: true,
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { booking: { id: string } }).booking.id;
}

async function withDevices(slug: string) {
  const biz = await setupBusiness(slug);
  for (const d of [
    { platform: 'ios', token: iosToken() },
    { platform: 'android', token: `${ANDROID_TOKEN}-${slug}` },
  ])
    expect((await biz.client.post('/api/v1/auth/push-devices', d)).status).toBe(200);
  return biz;
}

describe('phone notifications to business owners', () => {
  let fake: FakePush;
  beforeEach(() => {
    fake = new FakePush();
    vi.stubGlobal('fetch', fake.fetch);
    resetPushTokenCache();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('words the notification in Hebrew with the day and time', () => {
    const t = ownerPushText('booking_created', {
      customerName: 'נועה',
      serviceName: 'תספורת',
      startsAt: Date.UTC(2026, 11, 15, 8, 30),
      timeZone: 'Asia/Jerusalem',
    });
    expect(t.title).toBe('תור חדש · נועה');
    expect(t.body).toMatch(/^תספורת, .*15.* ב־10:30$/);
    expect(ownerPushText('booking_canceled', { ...sampleTime() }).title).toMatch(/^תור בוטל/);
  });

  it('queues nothing when no owner has the app', async () => {
    const biz = await setupBusiness('push-none');
    await customerBooks(biz);
    await settle();
    expect(await pushRows(biz.businessId)).toHaveLength(0);
  });

  it('sends a new booking to the owner’s iPhone through APNs and Android through FCM', async () => {
    const { cfg, ecPublic, rsaPublic } = await pushConfig();
    const biz = await withDevices('push-flow');
    const bookingId = await customerBooks(biz);
    const booking = await env.DB.prepare('SELECT starts_at FROM bookings WHERE id = ?1')
      .bind(bookingId)
      .first<{ starts_at: number }>();
    expect(booking).not.toBeNull();
    await requeue(biz.businessId);
    const rows = await pushRows(biz.businessId);
    expect(rows.map((r) => r.template)).toEqual(['owner_booking_created']);
    // A later change must not rewrite the time shown on an earlier notification.
    await env.DB.prepare(
      'UPDATE bookings SET starts_at = starts_at + 3600000, ends_at = ends_at + 3600000 WHERE id = ?1',
    )
      .bind(bookingId)
      .run();

    expect(await processOutbox({ ...env, ...cfg } as typeof env)).toBeGreaterThanOrEqual(1);
    expect((await pushRows(biz.businessId))[0]?.status).toBe('sent');

    const [apns] = fake.to('https://api.push.apple.com/');
    expect(apns?.url).toMatch(/\/3\/device\/[0-9a-f]{64}$/);
    expect(apns?.headers.get('apns-topic')).toBe('il.example.nineline');
    expect(apns?.headers.get('apns-push-type')).toBe('alert');
    const aps = JSON.parse(apns?.body ?? '{}') as {
      aps: { alert: { title: string; body: string } };
      path: string;
    };
    expect(aps.aps.alert.title).toBe('תור חדש · נועה לקוחה');
    expect(aps.aps.alert.body).toContain(` ב־${formatTime(booking?.starts_at ?? 0, 'Asia/Jerusalem')}`);
    expect(aps.path).toBe(`/app/bookings?booking=${bookingId}&business=${biz.businessId}`);
    // The provider token is an ES256 JWT that the key's public half verifies.
    const [head, claims, sig] = (apns?.headers.get('authorization') ?? '').replace('bearer ', '').split('.');
    expect(JSON.parse(new TextDecoder().decode(fromB64url(head ?? '')))).toEqual({
      alg: 'ES256',
      kid: 'KEY1234567',
    });
    expect(JSON.parse(new TextDecoder().decode(fromB64url(claims ?? ''))).iss).toBe('TEAM123456');
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        ecPublic,
        fromB64url(sig ?? ''),
        new TextEncoder().encode(`${head}.${claims}`),
      ),
    ).toBe(true);

    const [token] = fake.to('https://oauth2.googleapis.com/token');
    const assertion = new URLSearchParams(token?.body).get('assertion') ?? '';
    const [gHead, gClaims, gSig] = assertion.split('.');
    expect(JSON.parse(new TextDecoder().decode(fromB64url(gClaims ?? ''))).scope).toBe(
      'https://www.googleapis.com/auth/firebase.messaging',
    );
    expect(
      await crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        rsaPublic,
        fromB64url(gSig ?? ''),
        new TextEncoder().encode(`${gHead}.${gClaims}`),
      ),
    ).toBe(true);
    const [fcm] = fake.to('https://fcm.googleapis.com/');
    expect(fcm?.url).toBe('https://fcm.googleapis.com/v1/projects/nineline-test/messages:send');
    expect(fcm?.headers.get('authorization')).toBe('Bearer ya29.test');
    const msg = (JSON.parse(fcm?.body ?? '{}') as { message: Record<string, unknown> }).message as {
      token: string;
      data: { path: string };
      android: { notification: { channel_id: string } };
    };
    expect(msg.token).toBe(`${ANDROID_TOKEN}-push-flow`);
    expect(msg.data.path).toBe(`/app/bookings?booking=${bookingId}&business=${biz.businessId}`);
    expect(msg.android.notification.channel_id).toBe('bookings');

    // Nothing is sent twice.
    await processOutbox({ ...env, ...cfg } as typeof env);
    expect(fake.to('https://api.push.apple.com/')).toHaveLength(1);
    expect(fake.to('https://fcm.googleapis.com/')).toHaveLength(1);
  });

  it('does not notify the owner about a change they made themselves', async () => {
    const biz = await withDevices('push-self');
    const bookingId = await customerBooks(biz);
    await settle();
    expect(await pushRows(biz.businessId)).toHaveLength(1);
    const res = await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings/${bookingId}/status`, {
      status: 'canceled',
    });
    expect(res.status).toBe(200);
    await settle();
    expect((await pushRows(biz.businessId)).map((r) => r.template)).toEqual(['owner_booking_created']);
  });

  it('retries only the devices that failed, and forgets devices the services say are gone', async () => {
    const { cfg } = await pushConfig();
    const biz = await withDevices('push-retry');
    await customerBooks(biz);
    await requeue(biz.businessId);
    const full = { ...env, ...cfg } as typeof env;

    fake.fcm.push(Response.json({ error: { status: 'NOT_FOUND' } }, { status: 404 }));
    await processOutbox(full);
    let [row] = await pushRows(biz.businessId);
    expect(row?.status).toBe('pending');
    expect(await devices(biz.email)).toHaveLength(2);
    expect((JSON.parse(row?.payload_json ?? '{}') as { done: string[] }).done).toHaveLength(1);

    await env.DB.prepare(`UPDATE notification_outbox SET run_at = 0 WHERE id = ?1`).bind(row?.id).run();
    fake.fcm.push(
      Response.json(
        { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } },
        { status: 404 },
      ),
    );
    await processOutbox(full);
    [row] = await pushRows(biz.businessId);
    // The iPhone got it on the first try and was not sent it again.
    expect(fake.to('https://api.push.apple.com/')).toHaveLength(1);
    expect(fake.to('https://fcm.googleapis.com/')).toHaveLength(2);
    expect(row?.status).toBe('sent');
    expect((await devices(biz.email)).map((d) => d.platform)).toEqual(['ios']);

    // Apple: a token from an app built in Xcode is tried on the sandbox; one that is gone everywhere is removed.
    await customerBooks(biz, 4);
    await requeue(biz.businessId);
    fake.apns.push(Response.json({ reason: 'BadDeviceToken' }, { status: 400 }));
    fake.apns.push(Response.json({ reason: 'Unregistered' }, { status: 410 }));
    await processOutbox(full);
    expect(fake.to('https://api.sandbox.push.apple.com/')).toHaveLength(1);
    expect(await devices(biz.email)).toEqual([]);
  });

  it('cancels the notification when the server has no push keys', async () => {
    const biz = await withDevices('push-nokeys');
    await customerBooks(biz);
    await requeue(biz.businessId);
    await processOutbox(env);
    const [row] = await pushRows(biz.businessId);
    expect(row?.status).toBe('canceled');
    expect(row?.last_error).toBe('not_configured');
    expect(fake.seen).toHaveLength(0);
  });

  it('stays quiet when the owner switched notifications off on the phone', async () => {
    const biz = await withDevices('push-off');
    for (const d of await devices(biz.email))
      await biz.client.post('/api/v1/auth/push-devices/remove', { token: d.token });
    await customerBooks(biz);
    await settle();
    expect(await pushRows(biz.businessId)).toHaveLength(0);
  });
});

function sampleTime() {
  return {
    customerName: 'דנה',
    serviceName: 'גוונים',
    startsAt: Date.UTC(2026, 11, 15, 8, 30),
    timeZone: 'Asia/Jerusalem',
  };
}
