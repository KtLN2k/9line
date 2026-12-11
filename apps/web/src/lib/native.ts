/**
 * The iOS and Android apps (apps/mobile) run this same build inside Capacitor. There the page is
 * served from capacitor://localhost (iOS) or https://localhost (Android), so the API, shared links
 * and the public business pages live on the site's own address instead, and the session is a
 * Bearer token kept in the app's storage (ADR-0005). In a browser none of this runs.
 *
 * Plugins are imported only inside the app, so the website's bundle does not load them.
 */

import { deepLinkPath, externalTarget } from './nativeLinks';

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

/** The website's address. The app talks to it; the browser uses its own origin. */
export const SITE_ORIGIN: string = import.meta.env.VITE_SITE_ORIGIN || 'https://9line.co.il';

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

const TOKEN_KEY = 'nl_session';
let sessionToken: string | null = null;

export function currentSessionToken(): string | null {
  return isNativeApp() ? sessionToken : null;
}

/** Reads the stored token once, before the first API call. */
export async function loadSessionToken(): Promise<void> {
  if (!isNativeApp()) return;
  const { Preferences } = await import('@capacitor/preferences');
  sessionToken = (await Preferences.get({ key: TOKEN_KEY })).value;
}

export async function storeSessionToken(token: string | null): Promise<void> {
  if (!isNativeApp() || token === sessionToken) return;
  sessionToken = token;
  const { Preferences } = await import('@capacitor/preferences');
  if (token) await Preferences.set({ key: TOKEN_KEY, value: token });
  else await Preferences.remove({ key: TOKEN_KEY });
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
  await App.addListener('appUrlOpen', ({ url }) => {
    const path = deepLinkPath(url, SITE_ORIGIN);
    if (path) void router.navigate(path);
  });

  await StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  await SplashScreen.hide().catch(() => {});
}
