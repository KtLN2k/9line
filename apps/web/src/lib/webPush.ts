/**
 * Notifications in the browser for business owners (the website, and 9line added to the home
 * screen). The browser keeps the subscription; the server keeps its endpoint and keys, and sends
 * through the browser's own push service (worker/lib/webpush.ts). The service worker (public/sw.js)
 * shows them and opens the booking on a tap.
 *
 * iPhone and iPad get them only from 9line added to the home screen (iOS 16.4 and later), so there
 * the switch explains how to add it instead.
 */

import { api } from './api';
import type { PushState } from './push';
import { serviceWorkerRegistering } from './pwa';

function standalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  // iPadOS reports itself as a Mac with touch.
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function webPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** An iPhone in the browser: notifications come only once 9line is on the home screen. */
export function webPushNeedsInstall(): boolean {
  return typeof window !== 'undefined' && isIos() && !standalone() && !webPushSupported();
}

let key: Promise<string | null> | undefined;
function serverKey(): Promise<string | null> {
  key ??= api<{ publicKey: string | null }>('/auth/web-push/key')
    .then((r) => r.publicKey)
    .catch((err) => {
      key = undefined;
      throw err;
    });
  return key;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  // On a first visit the worker is registered only once the page has loaded: wait for it.
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await serviceWorkerRegistering());
  if (!reg) return null;
  // A fresh registration may still be installing: wait until it can receive pushes.
  return reg.active ? reg : navigator.serviceWorker.ready;
}

async function subscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  return reg ? reg.pushManager.getSubscription() : null;
}

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function register(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  await api('/auth/web-push', { method: 'POST', json: { endpoint: json.endpoint, keys: json.keys } });
}

export async function webPushState(): Promise<PushState> {
  if (webPushNeedsInstall()) return 'install';
  if (!webPushSupported() || !(await serverKey()) || !(await registration())) return 'unavailable';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await subscription()) ? 'on' : 'off';
}

export async function enableWebPush(): Promise<PushState> {
  const publicKey = await serverKey();
  const reg = await registration();
  if (!publicKey || !reg) return 'unavailable';
  const permission =
    Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission === 'denied') return 'blocked';
  if (permission !== 'granted') return 'off';
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with another server key can't receive ours: replace it.
  const current = sub?.options.applicationServerKey;
  if (sub && current && !sameBytes(new Uint8Array(current), keyBytes(publicKey))) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(publicKey),
  });
  await register(sub);
  return 'on';
}

export async function disableWebPush(): Promise<void> {
  const sub = await subscription();
  if (!sub) return;
  await api('/auth/web-push/remove', { method: 'POST', json: { endpoint: sub.endpoint } });
  await sub.unsubscribe().catch(() => {});
}

/** At sign-out: stop this browser's subscription; the server drops it with the session. */
export async function prepareWebPushLogout(): Promise<string | null> {
  if (!webPushSupported()) return null;
  const sub = await subscription().catch(() => null);
  if (!sub) return null;
  void sub.unsubscribe().catch(() => {});
  return sub.endpoint;
}

/**
 * At start-up with someone signed in: send the subscription again (it may have changed, or this
 * browser may now be signed in to another account), or retire it if notifications were blocked.
 */
export async function refreshWebPush(): Promise<void> {
  if (!webPushSupported()) return;
  const sub = await subscription();
  if (!sub) return;
  if (Notification.permission !== 'granted') {
    await disableWebPush();
    return;
  }
  await register(sub);
}

// ───────────── A customer's reminder before a booking ─────────────

/** Whether this browser can get a reminder (supported, set up on the server, worker running). */
export async function reminderAvailable(): Promise<boolean> {
  if (!webPushSupported()) return false;
  try {
    return Boolean((await serverKey()) && (await registration()));
  } catch {
    return false;
  }
}

/** Asks for permission if needed and subscribes this browser for a reminder about one booking. */
export async function subscribeReminder(manageToken: string): Promise<'on' | 'blocked' | 'off'> {
  const publicKey = await serverKey();
  const reg = await registration();
  if (!publicKey || !reg) return 'off';
  const permission =
    Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission === 'denied') return 'blocked';
  if (permission !== 'granted') return 'off';
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  await api(`/public/manage/${encodeURIComponent(manageToken)}/reminder`, {
    method: 'POST',
    json: { endpoint: json.endpoint, keys: json.keys },
  });
  return 'on';
}

export async function unsubscribeReminder(manageToken: string): Promise<void> {
  const sub = await subscription();
  if (!sub) return;
  await api(`/public/manage/${encodeURIComponent(manageToken)}/reminder/remove`, {
    method: 'POST',
    json: { endpoint: sub.endpoint },
  });
}

/** Paths a tapped notification may open: the owner's app, a booking's manage page, or the list. */
export function webTapPath(path: unknown): string | null {
  if (typeof path !== 'string' || path.length > 200) return null;
  if (/^\/m\/[A-Za-z0-9_-]{20,100}$/.test(path) || path === '/my') return path;
  return null;
}
