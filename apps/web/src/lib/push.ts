/**
 * Notifications for business owners: asking permission, registering this phone or browser with
 * the server, and opening the booking when a notification is tapped. In the iOS and Android apps
 * they come through Apple and Firebase (worker/lib/push.ts); on the website, through the browser's
 * own push service (./webPush.ts, worker/lib/webpush.ts).
 */

import type { PushNotificationsPlugin } from '@capacitor/push-notifications';
import { api } from './api';
import { playChime } from './chime';
import { isNativeApp, nativePlatform } from './native';
import { pushTapPath } from './nativeLinks';
import { DATA_CHANGED } from './useLoad';
import {
  disableWebPush,
  enableWebPush,
  prepareWebPushLogout,
  refreshWebPush,
  webPushNeedsInstall,
  webPushState,
  webPushSupported,
  webTapPath,
} from './webPush';

/** `install`: an iPhone in the browser, where notifications need 9line on the home screen first. */
export type PushState = 'unavailable' | 'off' | 'on' | 'blocked' | 'install';

/** The token this phone registered, kept so the person can switch notifications off again. */
const STORED_TOKEN = '9line:push-token';
/** Matches ANDROID_CHANNEL_ID on the server. */
const CHANNEL_ID = 'bookings';

/**
 * Android needs the Firebase settings file (google-services.json) in the build. The build sets
 * this when the file was added; without it, asking Android for a token would fail.
 */
const ANDROID_READY = import.meta.env.VITE_ANDROID_PUSH === 'true';

/** Native app notifications (Apple or Firebase), as opposed to the browser's. */
function nativePush(): boolean {
  if (!isNativeApp()) return false;
  const platform = nativePlatform();
  return platform === 'ios' || (platform === 'android' && ANDROID_READY);
}

let plugin: Promise<PushNotificationsPlugin> | undefined;
let registrationVersion = 0;
let pendingRegistration: Promise<void> | undefined;
function push() {
  plugin ??= import('@capacitor/push-notifications').then((m) => m.PushNotifications);
  return plugin;
}

function storedToken(): string | null {
  try {
    return localStorage.getItem(STORED_TOKEN);
  } catch {
    return null;
  }
}

function storeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(STORED_TOKEN, token);
    else localStorage.removeItem(STORED_TOKEN);
  } catch {
    // Storage may be unavailable; the switch then shows off after a restart.
  }
}

export function pushAvailable(): boolean {
  if (isNativeApp()) return nativePush();
  return webPushSupported() || webPushNeedsInstall();
}

export async function pushState(): Promise<PushState> {
  if (!isNativeApp()) return pushAvailable() ? webPushState() : 'unavailable';
  if (!nativePush()) return 'unavailable';
  const { receive } = await (await push()).checkPermissions();
  if (receive === 'denied') return 'blocked';
  return receive === 'granted' && storedToken() ? 'on' : 'off';
}

/** Asks the phone for this device's token. Resolves null if the phone could not give one. */
async function deviceToken(): Promise<string | null> {
  const p = await push();
  if (nativePlatform() === 'android') {
    await p
      .createChannel({
        id: CHANNEL_ID,
        name: 'תורים',
        description: 'תור חדש, ביטול או שינוי מועד',
        importance: 4,
      })
      .catch(() => {});
  }
  return new Promise((resolve) => {
    const handles: Promise<{ remove: () => Promise<void> }>[] = [];
    const done = (token: string | null) => {
      clearTimeout(timer);
      for (const h of handles) void h.then((x) => x.remove()).catch(() => {});
      resolve(token);
    };
    const timer = setTimeout(() => done(null), 20_000);
    handles.push(p.addListener('registration', ({ value }) => done(value)));
    handles.push(p.addListener('registrationError', () => done(null)));
    p.register().catch(() => done(null));
  });
}

async function sendToken(token: string, version: number): Promise<boolean> {
  while (pendingRegistration) await pendingRegistration.catch(() => {});
  if (version !== registrationVersion) return false;
  const previousToken = storedToken() ?? undefined;
  const registration = api('/auth/push-devices', {
    method: 'POST',
    json: { platform: nativePlatform() === 'ios' ? 'ios' : 'android', token, previousToken },
  }).then(() => storeToken(token));
  pendingRegistration = registration;
  try {
    await registration;
    return version === registrationVersion;
  } finally {
    pendingRegistration = undefined;
  }
}

/** Turns notifications on for the signed-in person: the phone's permission prompt, then registration. */
export async function enablePush(): Promise<PushState> {
  if (!isNativeApp())
    return webPushSupported() ? enableWebPush() : webPushNeedsInstall() ? 'install' : 'unavailable';
  if (!nativePush()) return 'unavailable';
  const version = registrationVersion;
  const p = await push();
  let { receive } = await p.checkPermissions();
  if (receive !== 'granted' && receive !== 'denied') ({ receive } = await p.requestPermissions());
  if (receive === 'denied') return 'blocked';
  if (receive !== 'granted') return 'off';
  const token = await deviceToken();
  if (!token) throw new Error('push-registration-failed');
  return (await sendToken(token, version)) ? 'on' : 'off';
}

async function stopLocalPush(): Promise<void> {
  storeToken(null);
  if (nativePush()) await (await push()).unregister();
}

/** Stops notifications to this phone. Keep the token available for retry if the server is offline. */
export async function disablePush(): Promise<void> {
  if (!isNativeApp()) return disableWebPush();
  registrationVersion++;
  await pendingRegistration?.catch(() => {});
  const token = storedToken();
  if (!token) return;
  await api('/auth/push-devices/remove', { method: 'POST', json: { token } });
  await stopLocalPush().catch(() => {});
}

/** Retire the token on-device and let the backend remove it together with the session. */
export async function preparePushLogout(): Promise<string | null> {
  if (!isNativeApp()) return prepareWebPushLogout();
  registrationVersion++;
  await pendingRegistration?.catch(() => {});
  const token = storedToken();
  if (token) void stopLocalPush().catch(() => {});
  return token;
}

/**
 * At start-up with someone signed in: phones can change their token, so register again when
 * notifications are on. If the person turned them off in the phone's settings, tell the server.
 */
export async function refreshPush(): Promise<void> {
  if (!isNativeApp()) return refreshWebPush();
  if (!nativePush() || !storedToken()) return;
  const version = registrationVersion;
  const { receive } = await (await push()).checkPermissions();
  if (version !== registrationVersion) return;
  if (receive !== 'granted') {
    await disablePush();
    return;
  }
  const token = await deviceToken();
  if (token) await sendToken(token, version).catch(() => {});
}

/** A notification arrived while 9line is open: refresh what is on screen, and chime if wanted. */
function arrived(): void {
  window.dispatchEvent(new CustomEvent(DATA_CHANGED, { detail: {} }));
  playChime();
}

/**
 * Opens the booking when a notification is tapped, also when the tap started the app, and keeps
 * the open screen current when one arrives.
 */
export async function listenForPushTaps(navigate: (path: string) => void): Promise<void> {
  if (!isNativeApp()) {
    if (!webPushSupported()) return;
    navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
      const msg = e.data as { type?: string; path?: unknown } | null;
      // Only the owner's notifications refresh the open screen and chime.
      if (msg?.type === '9line-push') {
        if (pushTapPath(msg)) arrived();
      } else if (msg?.type === '9line-push-open') {
        const path = pushTapPath(msg) ?? webTapPath(msg.path);
        if (path) navigate(path);
      }
    });
    return;
  }
  if (!nativePush()) return;
  const p = await push();
  await p.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const path = pushTapPath(notification.data);
    if (path) navigate(path);
  });
  await p.addListener('pushNotificationReceived', arrived);
}
