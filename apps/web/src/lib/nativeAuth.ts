/**
 * Rules for Google and Apple sign-in inside the iOS and Android apps (stage 3). No DOM or plugin use
 * here, so the worker test suite can check them; native.ts does the plugin calls.
 *
 * The phone's own sign-in screen returns a one-time code, never a session. The app sends that code
 * to POST /auth/native/:provider, and the server redeems it with its own secret (ADR-0005).
 */

export type NativeProvider = 'google' | 'apple';

/** The part of GET /auth/providers the app needs. */
export interface NativeProviderInfo {
  google?: boolean;
  appleNative?: boolean;
  /** Sent to the app only, when Google is configured on the server. */
  googleWebClientId?: string;
}

/**
 * Which sign-in buttons the app shows, in order.
 * - Google needs the server's web client id; on iOS it also needs the app's own iOS client id,
 *   which is built into the app (VITE_GOOGLE_IOS_CLIENT_ID) with its URL scheme.
 * - Apple is offered on iOS only: the server redeems Apple codes issued to the iOS bundle id.
 *   On iOS, Apple's review rule 4.8 needs it beside Google, so Google waits for it there.
 */
export function nativeSignInProviders(
  platform: string,
  info: NativeProviderInfo,
  iosGoogleClientId: string,
): NativeProvider[] {
  const google =
    Boolean(info.google && info.googleWebClientId) &&
    (platform === 'android' || (platform === 'ios' && validIosGoogleClientId(iosGoogleClientId)));
  if (platform === 'android') return google ? ['google'] : [];
  if (platform !== 'ios' || !info.appleNative) return [];
  return google ? ['apple', 'google'] : ['apple'];
}

export function validIosGoogleClientId(clientId: string): boolean {
  return /^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(clientId) && clientId.trim() === clientId;
}

export interface NativeCredential {
  code: string;
  name?: string;
}

/** The code (and, from Apple's first sign-in, the person's name) out of the plugin's answer. */
export function nativeCredential(provider: NativeProvider, response: unknown): NativeCredential | null {
  const r = (response as { result?: Record<string, unknown> } | null)?.result;
  if (!r || typeof r !== 'object') return null;
  if (provider === 'google') {
    const code = r.responseType === 'offline' ? r.serverAuthCode : undefined;
    return typeof code === 'string' && code.length >= 8 ? { code } : null;
  }
  const code = r.authorizationCode;
  if (typeof code !== 'string' || code.length < 8) return null;
  const profile = (r.profile ?? {}) as { givenName?: unknown; familyName?: unknown };
  const name = [profile.givenName, profile.familyName]
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .map((part) => part.trim())
    .join(' ')
    .slice(0, 120);
  return name ? { code, name } : { code };
}

/** The person closed the sign-in screen. Nothing to report then. */
export function isSignInCancelled(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'USER_CANCELLED';
}

// MainActivity gets RESULT_CANCELED before the plugin can turn it into a generic failure.
export async function withAndroidGoogleCancellation<T>(
  events: EventTarget,
  login: () => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const cancelled = new Promise<never>((_, reject) => {
    events.addEventListener(
      '9line:google-sign-in-cancelled',
      () => reject(Object.assign(new Error('Sign-in cancelled'), { code: 'USER_CANCELLED' })),
      { once: true, signal: controller.signal },
    );
  });
  try {
    return await Promise.race([Promise.resolve().then(login), cancelled]);
  } finally {
    controller.abort();
  }
}
