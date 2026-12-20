import { sampleForSlug } from '@9line/shared';
import { isNativeApp } from './native';

/**
 * Google AdSense, on the website's business pages and home page only.
 *
 * The server opens the page's security policy for Google only on /b/:slug and /, and only when ads are
 * on; it then marks the document with <meta name="9line-ads" content="on">. Without that mark (any
 * other page, the app, an old cached shell) nothing here ever loads a Google script.
 */
export function adsPath(pathname: string, search = ''): boolean {
  if (new URLSearchParams(search).has('book')) return false;
  if (pathname === '/') return true;
  const slug = /^\/b\/([^/]+)\/?$/.exec(pathname)?.[1];
  return Boolean(slug && !sampleForSlug(slug));
}

export function adsPageAllowed(): boolean {
  if (typeof document === 'undefined' || isNativeApp()) return false;
  if (!adsPath(window.location.pathname, window.location.search)) return false;
  return document.querySelector('meta[name="9line-ads"][content="on"]') !== null;
}

/** True when this document was served with the ads policy, whatever page it shows now. */
export function adsPolicyOpen(): boolean {
  return typeof document !== 'undefined' && document.querySelector('meta[name="9line-ads"]') !== null;
}

const CLIENT_RE = /^ca-pub-\d{10,20}$/;
let loaded = false;

export function loadAdsense(client: string): boolean {
  if (!adsPageAllowed() || !CLIENT_RE.test(client)) return false;
  if (loaded) return true;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(s);
  loaded = true;
  return true;
}

/** Asks AdSense to fill one <ins class="adsbygoogle"> that is already in the page. */
export function fillAdsenseSlot(): void {
  const w = window as Window & { adsbygoogle?: unknown[] };
  w.adsbygoogle = w.adsbygoogle ?? [];
  w.adsbygoogle.push({});
}

/**
 * Leaving the ad pages in a document that runs under the ads policy: load the next page fresh, so
 * management screens, sign-in, the sample page and the booking manage link always get the strict
 * policy and no Google script.
 */
export function needsFreshLoad(pathname: string, search: string): boolean {
  return adsPolicyOpen() && !adsPath(pathname, search);
}
