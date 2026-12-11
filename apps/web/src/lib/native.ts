/**
 * The iOS and Android apps (apps/mobile) run this same build inside Capacitor. There the page is
 * served from capacitor://localhost (iOS) or https://localhost (Android), so the API, shared links
 * and the public business pages live on the site's own address instead, and the session is a
 * Bearer token kept in the app's storage (ADR-0005). In a browser none of this runs.
 *
 * Plugins are imported only inside the app, so the website's bundle does not load them.
 */

import {
  type NativeCredential,
  type NativeProvider,
  nativeCredential,
  validIosGoogleClientId,
  withAndroidGoogleCancellation,
} from './nativeAuth';
import { deepLinkPath, externalTarget } from './nativeLinks';

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

/** The website's address. The app talks to it; the browser uses its own origin. */
const PREVIEW_ORIGIN = 'https://9line-preview.versus-magazine.workers.dev';
export const SITE_ORIGIN = new URL(import.meta.env.VITE_SITE_ORIGIN || PREVIEW_ORIGIN).origin;

/** "ios" or "android" inside the app, "web" in a browser. */
export function nativePlatform(): string {
  if (typeof window === 'undefined') return 'web';
  const cap = (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap?.getPlatform?.() ?? 'web';
}

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

/** Prefix for API calls: empty on the website (same origin), the site's address in the app. */
export function apiBase(): string {
  return isNativeApp() ? SITE_ORIGIN : '';
}

/** Address for links people share or open elsewhere (public pages, manage links). */
export function siteOrigin(): string {
  return isNativeApp() ? SITE_ORIGIN : window.location.origin;
}

// --- Session token (app only) ---------------------------------------------------------------

interface SessionVaultPlugin {
  read(): Promise<{ token?: string }>;
  write(data: { token: string }): Promise<void>;
  clear(): Promise<void>;
}

let sessionToken: string | null = null;
let sessionWrites = Promise.resolve();
let vault: Promise<SessionVaultPlugin> | undefined;

function sessionVault() {
  vault ??= import('@capacitor/core').then(({ registerPlugin }) =>
    registerPlugin<SessionVaultPlugin>('SessionVault'),
  );
  return vault;
}

export function currentSessionToken(): string | null {
  return isNativeApp() ? sessionToken : null;
}

/** Reads the stored token once, before the first API call. */
export async function loadSessionToken(): Promise<void> {
  if (!isNativeApp()) return;
  const saved = await (await sessionVault()).read();
  sessionToken = saved.token ?? null;
}

export async function storeSessionToken(token: string | null): Promise<void> {
  if (!isNativeApp() || token === sessionToken) return;
  sessionToken = token;
  // Keep writes ordered so an earlier sign-in can't restore a token after a concurrent sign-out.
  sessionWrites = sessionWrites
    .then(async () => {
      const storage = await sessionVault();
      if (token) await storage.write({ token });
      else await storage.clear();
    })
    .catch(() => {
      // A device vault may be temporarily unavailable. The session then only lives in memory.
      console.warn('9line could not update native session storage.');
    });
  await sessionWrites;
}

// --- Google and Apple sign-in (app only) ---------------------------------------------------

/** The app's own Google iOS client id. Built in, because iOS also needs its reversed form as a URL scheme. */
const iosClientId = import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID ?? '';
export const GOOGLE_IOS_CLIENT_ID = validIosGoogleClientId(iosClientId) ? iosClientId : '';

/**
 * Shows the phone's own Google or Apple sign-in and returns the one-time code for the server, or
 * null when the answer held no code. Closing the sign-in screen rejects with USER_CANCELLED.
 */
export async function nativeSignIn(
  provider: NativeProvider,
  googleWebClientId: string | undefined,
): Promise<NativeCredential | null> {
  const { SocialLogin } = await import('@capgo/capacitor-social-login');
  if (provider === 'google') {
    // Offline mode: Google returns a "server auth code" issued to our web client, which only the
    // server can redeem. Android finds the client by package name and signing key; iOS by its own id.
    await SocialLogin.initialize({
      google: {
        webClientId: googleWebClientId,
        iOSClientId: GOOGLE_IOS_CLIENT_ID || undefined,
        iOSServerClientId: googleWebClientId,
        mode: 'offline',
      },
    });
    const login = () => SocialLogin.login({ provider: 'google', options: {} });
    const res =
      nativePlatform() === 'android' ? await withAndroidGoogleCancellation(window, login) : await login();
    return nativeCredential('google', res);
  }
  // iOS only. useProperTokenExchange returns Apple's raw authorization code; an empty redirectUrl keeps
  // the plugin from posting it anywhere itself.
  await SocialLogin.initialize({ apple: { redirectUrl: '', useProperTokenExchange: true } });
  const res = await SocialLogin.login({ provider: 'apple', options: { scopes: ['email', 'name'] } });
  return nativeCredential('apple', res);
}

// --- Opening things outside the app ---------------------------------------------------------

/** Opens a web address in the phone's browser sheet (Safari view / Chrome custom tab). */
export async function openExternal(url: string): Promise<void> {
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url });
}

/** The phone's share sheet. Returns false if the person closed it or sharing is unavailable. */
export async function shareNative(title: string, url: string): Promise<boolean> {
  try {
    const { Share } = await import('@capacitor/share');
    await Share.share({ title, url, dialogTitle: title });
    return true;
  } catch {
    return false;
  }
}

interface AppRouter {
  navigate: (to: string, opts?: { replace?: boolean }) => unknown;
  state: { location: { pathname: string } };
}

/** App-only wiring: links, back button, deep links, status bar and splash screen. */
export async function setupNativeApp(router: AppRouter): Promise<void> {
  if (!isNativeApp()) return;
  document.documentElement.dataset.nativeApp = 'true';

  // The app is for business owners: it opens on the dashboard (RequireAuth sends to login).
  if (router.state.location.pathname === '/') void router.navigate('/app', { replace: true });

  const appOrigin = `${window.location.protocol}//${window.location.host}`;
  document.addEventListener(
    'click',
    (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.hasAttribute('download')) return;
      const target = externalTarget(
        a.getAttribute('href') ?? '',
        a.target === '_blank',
        appOrigin,
        SITE_ORIGIN,
      );
      if (!target) return;
      e.preventDefault();
      void openExternal(target);
    },
    true,
  );

  const [{ App }, { StatusBar, Style }, { SplashScreen }] = await Promise.all([
    import('@capacitor/app'),
    import('@capacitor/status-bar'),
    import('@capacitor/splash-screen'),
  ]);

  await App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.minimizeApp();
  });
  function openAppLink(url: string) {
    const path = deepLinkPath(url, SITE_ORIGIN);
    if (path) void router.navigate(path);
  }
  let receivedLink = false;
  await App.addListener('appUrlOpen', ({ url }) => {
    receivedLink = true;
    openAppLink(url);
  });
  const launch = await App.getLaunchUrl().catch(() => undefined);
  if (launch?.url && !receivedLink) openAppLink(launch.url);

  await StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  await SplashScreen.hide().catch(() => {});
}
