import { b64url } from './crypto';
import type { AppEnv } from './types';

/**
 * Phone notifications for business owners, sent straight from the Worker (no SDK):
 * - iPhone: Apple's push service (APNs), with a token-based (.p8) key.
 * - Android: Firebase Cloud Messaging's HTTP v1 API, with a service account used only to send.
 *
 * Both answer "this device is gone" for tokens of apps that were removed; those devices are deleted.
 */

type Env = AppEnv['Bindings'];

export interface PushMessage {
  title: string;
  body: string;
  /** A path inside the app (/app/...) to open when the notification is tapped. */
  path: string;
  /** Same id ⇒ the phone replaces the earlier notification instead of showing a second one. */
  collapseId: string;
  /** Browser push only: how long it may wait for an offline browser. Default and most a day. */
  ttlSeconds?: number;
}

export type PushResult = 'sent' | 'gone' | 'not_configured' | 'error';

export interface PushDevice {
  id: string;
  platform: 'ios' | 'android';
  token: string;
}

export function apnsConfigured(env: Env): boolean {
  return Boolean(env.APNS_KEY_ID && env.APNS_PRIVATE_KEY && env.APPLE_TEAM_ID && env.APPLE_BUNDLE_ID);
}

export function fcmConfigured(env: Env): boolean {
  return serviceAccount(env) !== null;
}

export function sendPush(env: Env, device: PushDevice, msg: PushMessage): Promise<PushResult> {
  return device.platform === 'ios' ? sendApns(env, device.token, msg) : sendFcm(env, device.token, msg);
}

// ───────────── Shared signing ─────────────

const enc = new TextEncoder();
const json64 = (o: unknown) => b64url(enc.encode(JSON.stringify(o)));

function pemBody(pem: string): Uint8Array<ArrayBuffer> {
  const b64 = pem
    .replace(/\\n/g, '\n')
    .replace(/-----[^-]+-----/g, '')
    .replace(/\s+/g, '');
  return Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
}

/** Tokens are reused for a while: Apple refuses a new one more often than every 20 minutes. */
interface Cached {
  value: string;
  until: number;
  /** The settings it was made from, so changed secrets take effect at once. */
  source: string;
}
const cache = new Map<string, Cached>();

/** For tests: forget cached provider tokens. */
export function resetPushTokenCache(): void {
  cache.clear();
}

// ───────────── Apple (APNs) ─────────────

const APNS_HOSTS = ['https://api.push.apple.com', 'https://api.sandbox.push.apple.com'] as const;

async function apnsJwt(env: Env): Promise<string> {
  const source = `${env.APPLE_TEAM_ID}|${env.APNS_KEY_ID}|${env.APNS_PRIVATE_KEY}`;
  const hit = cache.get('apns');
  const now = Date.now();
  if (hit && hit.source === source && hit.until > now) return hit.value;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemBody(env.APNS_PRIVATE_KEY ?? ''),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const signing = `${json64({ alg: 'ES256', kid: env.APNS_KEY_ID })}.${json64({
    iss: env.APPLE_TEAM_ID,
    iat: Math.floor(now / 1000),
  })}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(signing));
  const value = `${signing}.${b64url(sig)}`;
  // Apple accepts a token for an hour; renew well before that.
  cache.set('apns', { value, until: now + 45 * 60_000, source });
  return value;
}

/** Device tokens from Apple are hex. Anything else can't be one, and must not reach the URL. */
const APNS_TOKEN = /^[0-9a-f]{32,256}$/i;

async function sendApns(env: Env, token: string, msg: PushMessage): Promise<PushResult> {
  if (!apnsConfigured(env)) return 'not_configured';
  if (!APNS_TOKEN.test(token)) return 'gone';
  const payload = JSON.stringify({
    aps: { alert: { title: msg.title, body: msg.body }, sound: 'default' },
    path: msg.path,
  });
  // Apps installed from Xcode get sandbox tokens; TestFlight and the App Store get production ones.
  // A token from the other environment is answered with BadDeviceToken, so try the second one.
  for (const host of APNS_HOSTS) {
    const res = await fetch(`${host}/3/device/${token}`, {
      method: 'POST',
      headers: {
        authorization: `bearer ${await apnsJwt(env)}`,
        'apns-topic': env.APPLE_BUNDLE_ID ?? '',
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'apns-collapse-id': msg.collapseId.slice(0, 64),
        'content-type': 'application/json',
      },
      body: payload,
    });
    if (res.ok) return 'sent';
    const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason ?? '';
    if (res.status === 410 || reason === 'Unregistered') return 'gone';
    if (reason === 'BadDeviceToken') continue;
    if (reason === 'ExpiredProviderToken' || reason === 'InvalidProviderToken') cache.delete('apns');
    console.warn(`apns push failed: ${res.status} ${reason}`);
    return 'error';
  }
  return 'gone';
}

// ───────────── Android (Firebase Cloud Messaging, HTTP v1) ─────────────

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  private_key_id?: string;
}

function serviceAccount(env: Env): ServiceAccount | null {
  if (!env.FCM_SERVICE_ACCOUNT) return null;
  try {
    const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT) as Partial<ServiceAccount>;
    if (!sa.project_id || !sa.client_email || !sa.private_key) return null;
    if (!/^[a-z0-9-]{4,64}$/.test(sa.project_id)) return null;
    return sa as ServiceAccount;
  } catch {
    return null;
  }
}

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

async function fcmAccessToken(sa: ServiceAccount): Promise<string | null> {
  const source = `${sa.client_email}|${sa.private_key_id ?? ''}|${sa.private_key.length}`;
  const hit = cache.get('fcm');
  const now = Date.now();
  if (hit && hit.source === source && hit.until > now) return hit.value;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemBody(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const iat = Math.floor(now / 1000);
  const signing = `${json64({ alg: 'RS256', typ: 'JWT', ...(sa.private_key_id ? { kid: sa.private_key_id } : {}) })}.${json64(
    { iss: sa.client_email, scope: FCM_SCOPE, aud: GOOGLE_TOKEN_URL, iat, exp: iat + 3600 },
  )}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(signing));
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${signing}.${b64url(sig)}`,
    }),
  });
  if (!res.ok) {
    console.warn(`fcm token request failed: ${res.status}`);
    return null;
  }
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) return null;
  const lifetime = Math.min(body.expires_in ?? 3600, 3600) * 1000;
  cache.set('fcm', { value: body.access_token, until: now + lifetime - 10 * 60_000, source });
  return body.access_token;
}

/** The Android notification channel the app creates (see src/lib/push.ts). */
export const ANDROID_CHANNEL_ID = 'bookings';

async function sendFcm(env: Env, token: string, msg: PushMessage): Promise<PushResult> {
  const sa = serviceAccount(env);
  if (!sa) return 'not_configured';
  const access = await fcmAccessToken(sa);
  if (!access) return 'error';
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: msg.title, body: msg.body },
        data: { path: msg.path },
        android: {
          priority: 'HIGH',
          notification: { channel_id: ANDROID_CHANNEL_ID, tag: msg.collapseId, sound: 'default' },
        },
      },
    }),
  });
  if (res.ok) return 'sent';
  const err = (
    (await res.json().catch(() => ({}))) as {
      error?: { status?: string; details?: { errorCode?: string }[] };
    }
  ).error;
  const code = err?.details?.find((d) => d.errorCode)?.errorCode ?? err?.status ?? '';
  // A missing project also returns 404. Only FCM's explicit token error invalidates this device.
  if (code === 'UNREGISTERED') return 'gone';
  if (res.status === 401) cache.delete('fcm');
  console.warn(`fcm push failed: ${res.status} ${code}`);
  return 'error';
}
