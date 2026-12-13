import { b64url, fromB64url } from './crypto';
import type { PushMessage, PushResult } from './push';
import type { AppEnv } from './types';

/**
 * Notifications in the browser (the website, and the app added to the home screen), sent straight
 * from the Worker with no SDK: the payload is encrypted for the browser (RFC 8291, aes128gcm) and
 * the request is signed with this server's VAPID key (RFC 8292).
 *
 * Keys: VAPID_PUBLIC_KEY is the uncompressed P-256 point (65 bytes), base64url, the same value the
 * browser gets as applicationServerKey. VAPID_PRIVATE_KEY is the 32-byte private scalar, base64url.
 * VAPID_SUBJECT is a mailto: or https: contact for the push services. `scripts/vapid-keys.mjs`
 * makes a pair.
 */

type Env = AppEnv['Bindings'];

export interface WebPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export function webPushConfigured(env: Env): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
}

/**
 * Only the browsers' own push services. An endpoint is supplied by the browser, so anything else
 * is refused before the Worker sends a request to it.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

export function isPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  return PUSH_HOSTS.some((re) => re.test(url.hostname));
}

const enc = new TextEncoder();

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hmac(
  key: Uint8Array<ArrayBuffer>,
  data: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

/** Imports the public point of a P-256 key given as 65 raw bytes. */
function importPublic(raw: Uint8Array<ArrayBuffer>, usage: 'ecdh' | 'ecdsa') {
  return crypto.subtle.importKey(
    'raw',
    raw,
    usage === 'ecdh' ? { name: 'ECDH', namedCurve: 'P-256' } : { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    usage === 'ecdh' ? [] : ['verify'],
  );
}

/** The record size written into the header. One record holds the whole (small) message. */
const RECORD_SIZE = 4096;

/**
 * The ECDH parameters. The runtime reads the standard `public` member; its type file names it
 * `$public` (a C++ keyword workaround), so the object is typed by hand.
 */
function ecdhWith(publicKey: CryptoKey): SubtleCryptoDeriveKeyAlgorithm {
  return { name: 'ECDH', public: publicKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
}

/**
 * Encrypts `plaintext` for one browser subscription (RFC 8291 §3.4, RFC 8188). `salt` and
 * `serverKeys` are for tests only; in use both are fresh for every message.
 */
export async function encryptPayload(
  plaintext: Uint8Array<ArrayBuffer>,
  sub: { p256dh: string; auth: string },
  salt: Uint8Array<ArrayBuffer> = crypto.getRandomValues(new Uint8Array(16)),
  serverKeys?: CryptoKeyPair,
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = fromB64url(sub.p256dh);
  const authSecret = fromB64url(sub.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length < 16)
    throw new Error('bad-subscription');
  const keys =
    serverKeys ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair);
  const asPublic = new Uint8Array((await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer);
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(ecdhWith(await importPublic(uaPublic, 'ecdh')), keys.privateKey, 256),
  );
  // PRK_key = HMAC(auth_secret, ecdh_secret); IKM = HMAC(PRK_key, key_info || 0x01).
  const prkKey = await hmac(authSecret, ecdhSecret);
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1]));
  const ikm = await hmac(prkKey, keyInfo);
  const prk = await hmac(salt, ikm);
  const cek = (
    await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))
  ).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(
    0,
    12,
  );
  const key = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  // One record, so it is the last one: the delimiter is 0x02, with no padding after it.
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(plaintext, new Uint8Array([2]))),
  );
  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, sealed);
}

const json64 = (o: unknown) => b64url(enc.encode(JSON.stringify(o)));

/** The VAPID header for one push service (its origin is the token's audience). */
export async function vapidAuthorization(env: Env, endpoint: string, now = Date.now()): Promise<string> {
  const pub = fromB64url(env.VAPID_PUBLIC_KEY ?? '');
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('bad-vapid-key');
  const key = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: b64url(pub.slice(1, 33)),
      y: b64url(pub.slice(33, 65)),
      d: env.VAPID_PRIVATE_KEY,
      ext: false,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signing = `${json64({ typ: 'JWT', alg: 'ES256' })}.${json64({
    aud: new URL(endpoint).origin,
    // Push services accept at most 24 hours.
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: env.VAPID_SUBJECT,
  })}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(signing));
  return `vapid t=${signing}.${b64url(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}

/** A Topic header is at most 32 URL-safe characters: the collapse id, hashed to fit. */
async function topicOf(collapseId: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(collapseId)));
  return b64url(digest).slice(0, 32);
}

export async function sendWebPush(env: Env, sub: WebPushSubscription, msg: PushMessage): Promise<PushResult> {
  if (!webPushConfigured(env)) return 'not_configured';
  if (!isPushEndpoint(sub.endpoint)) return 'gone';
  let body: Uint8Array<ArrayBuffer>;
  try {
    body = await encryptPayload(
      enc.encode(JSON.stringify({ title: msg.title, body: msg.body, path: msg.path, tag: msg.collapseId })),
      sub,
    );
  } catch {
    // Keys the browser could never have made: this subscription can't receive anything.
    return 'gone';
  }
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
    headers: {
      authorization: await vapidAuthorization(env, sub.endpoint),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      // How long the push service may hold it for a browser that is offline (at most a day).
      ttl: String(Math.max(0, Math.min(24 * 3600, Math.floor(msg.ttlSeconds ?? 24 * 3600)))),
      urgency: 'high',
      topic: await topicOf(msg.collapseId),
    },
    body,
  });
  if (res.ok) return 'sent';
  // The browser unsubscribed, or the subscription expired.
  if (res.status === 404 || res.status === 410) return 'gone';
  console.warn(`web push failed: ${res.status}`);
  return 'error';
}
