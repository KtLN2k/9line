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

/** Path inside the app for a universal / app link, or null when it is not one of ours. */
export function deepLinkPath(link: string, site: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const ours = new URL(site);
  const host = url.hostname.replace(/^www\./, '');
  if (url.protocol !== 'https:' || host !== ours.hostname.replace(/^www\./, '')) return null;
  return `${url.pathname}${url.search}${url.hash}` || '/';
}
