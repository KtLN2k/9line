/**
 * Link rules for the iOS and Android apps (see native.ts). No DOM or plugin use here, so the
 * worker test suite can check them.
 */

/**
 * Where a tapped link should go inside the app.
 * - http(s) on another origin, or any link marked target=_blank: the browser sheet. In-app paths
 *   opened "in a new tab" (privacy, terms, the public page) open on the website.
 * - Other schemes (tel:, mailto:, whatsapp:, waze:) are left to the system.
 * - Everything else stays in the app.
 */
export function externalTarget(
  href: string,
  targetBlank: boolean,
  appOrigin: string,
  site: string,
): string | null {
  let url: URL;
  try {
    url = new URL(href, appOrigin);
  } catch {
    return null;
  }
  // Compared by scheme and host: URL gives custom schemes (capacitor://) an opaque "null" origin.
  const inApp = `${url.protocol}//${url.host}` === appOrigin;
  if (inApp) return targetBlank ? `${site}${url.pathname}${url.search}${url.hash}` : null;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return url.href;
}

const APP_LINK_PATHS = new Set(['/app', '/login', '/register', '/verify-email', '/reset-password']);

/** Owner and authentication links open in the app. Customer and marketing pages stay on the web. */
export function deepLinkPath(link: string, site: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const ours = new URL(site);
  const mainHosts = ['9line.co.il', 'www.9line.co.il'];
  const sameHost =
    url.hostname === ours.hostname || (mainHosts.includes(ours.hostname) && mainHosts.includes(url.hostname));
  if (url.protocol !== 'https:' || !sameHost || url.port !== ours.port) return null;
  if (!APP_LINK_PATHS.has(url.pathname) && !url.pathname.startsWith('/app/')) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * The screen a tapped phone notification opens: only a path inside the owner's dashboard, as the
 * server sends it (/app/bookings?booking=…&business=…). Anything else opens nothing.
 */
export function pushTapPath(data: unknown): string | null {
  const path = (data as { path?: unknown } | null)?.path;
  if (typeof path !== 'string' || path.length > 200) return null;
  if (/^\/app(?:\/[a-z-]+)*$/.test(path)) return path;
  // A request for one of several businesses opens the owner's home on that business.
  if (/^\/app\?business=[A-Za-z0-9_-]{1,64}$/.test(path)) return path;
  return /^\/app\/bookings\?booking=[A-Za-z0-9_-]{1,64}(?:&business=[A-Za-z0-9_-]{1,64})?$/.test(path)
    ? path
    : null;
}
