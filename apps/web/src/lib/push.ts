/**
 * Phone notifications in the iOS and Android apps: asking permission, registering this phone with
 * the server, and opening the booking when a notification is tapped. The server sends them
 * (worker/lib/push.ts). On the website nothing here runs.
 */

import type { PushNotificationsPlugin } from '@capacitor/push-notifications';
import { api } from './api';
import { isNativeApp, nativePlatform } from './native';
import { pushTapPath } from './nativeLinks';

export type PushState = 'unavailable' | 'off' | 'on' | 'blocked';

/** The token this phone registered, kept so the person can switch notifications off again. */
const STORED_TOKEN = '9line:push-token';
/** Matches ANDROID_CHANNEL_ID on the server. */
const CHANNEL_ID = 'bookings';

/**
 * Android needs the Firebase settings file (google-services.json) in the build. The build sets
 * this when the file was added; without it, asking Android for a token would fail.
 */
const ANDROID_READY = import.meta.env.VITE_ANDROID_PUSH === 'true';

export function pushAvailable(): boolean {
  if (!isNativeApp()) return false;
  const platform = nativePlatform();
  return platform === 'ios' || (platform === 'android' && ANDROID_READY);
}

let plugin: Promise<PushNotificationsPlugin> | undefined;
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

export async function pushState(): Promise<PushState> {
  if (!pushAvailable()) return 'unavailable';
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
      for (const h of handles) void h.then((x) => x.remove());
      resolve(token);
    };
    const timer = setTimeout(() => done(null), 20_000);
    handles.push(p.addListener('registration', ({ value }) => done(value)));
    handles.push(p.addListener('registrationError', () => done(null)));
    p.register().catch(() => done(null));
  });
}

async function sendToken(token: string) {
  await api('/auth/push-devices', {
    method: 'POST',
    json: { platform: nativePlatform() === 'ios' ? 'ios' : 'android', token },
  });
  storeToken(token);
}

/** Turns notifications on for the signed-in person: the phone's permission prompt, then registration. */
export async function enablePush(): Promise<PushState> {
  if (!pushAvailable()) return 'unavailable';
  const p = await push();
  let { receive } = await p.checkPermissions();
  if (receive !== 'granted' && receive !== 'denied') ({ receive } = await p.requestPermissions());
  if (receive === 'denied') return 'blocked';
  if (receive !== 'granted') return 'off';
  const token = await deviceToken();
  if (!token) throw new Error('push-registration-failed');
  await sendToken(token);
  return 'on';
}

/** Stops notifications to this phone. Called from the switch and before signing out. */
export async function disablePush(): Promise<void> {
  const token = storedToken();
  if (!token) return;
  storeToken(null);
  await api('/auth/push-devices/remove', { method: 'POST', json: { token } }).catch(() => {});
  if (pushAvailable()) await (await push()).unregister().catch(() => {});
}

/**
 * At start-up with someone signed in: phones can change their token, so register again when
 * notifications are on. If the person turned them off in the phone's settings, tell the server.
 */
export async function refreshPush(): Promise<void> {
  if (!pushAvailable() || !storedToken()) return;
  const { receive } = await (await push()).checkPermissions();
  if (receive !== 'granted') {
    await disablePush();
    return;
  }
  const token = await deviceToken();
  if (token) await sendToken(token).catch(() => {});
}

/** Opens the booking when a notification is tapped, also when the tap started the app. */
export async function listenForPushTaps(navigate: (path: string) => void): Promise<void> {
  if (!pushAvailable()) return;
  await (await push()).addListener('pushNotificationActionPerformed', ({ notification }) => {
    const path = pushTapPath(notification.data);
    if (path) navigate(path);
  });
}
