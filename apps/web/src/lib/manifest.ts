import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { discardInstallPrompt } from './pwa';

/**
 * Which web app manifest a page offers, so "Add to home screen" opens the page that was saved:
 * - the owner's screens (and sign-in) → /manifest.webmanifest, which opens the dashboard;
 * - a business page → that business's own manifest, which opens the business page;
 * - every other public page → /site.webmanifest, which opens the home page.
 * The worker already writes the right link into a business page's HTML; this keeps it right
 * while moving between screens without a reload.
 */
const OWNER = [
  '/app',
  '/admin',
  '/onboarding',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
];

export function manifestFor(pathname: string): string {
  const business = /^\/b\/([^/]+)\/?$/.exec(pathname);
  if (business?.[1]) return `/b/${business[1]}/manifest.webmanifest`;
  if (OWNER.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return '/manifest.webmanifest';
  return '/site.webmanifest';
}

function headTag<T extends HTMLElement>(selector: string, make: () => T): T {
  const found = document.head.querySelector<T>(selector);
  if (found) return found;
  const el = make();
  document.head.append(el);
  return el;
}

/** The name iPhone suggests for the home-screen icon. */
export function setHomeScreenTitle(title: string) {
  const meta = headTag('meta[name="apple-mobile-web-app-title"]', () => {
    const m = document.createElement('meta');
    m.name = 'apple-mobile-web-app-title';
    return m;
  });
  meta.content = title.slice(0, 30);
}

export function useRouteManifest() {
  const { pathname } = useLocation();
  useEffect(() => {
    const link = headTag('link[rel="manifest"]', () => {
      const l = document.createElement('link');
      l.rel = 'manifest';
      return l;
    });
    const href = manifestFor(pathname);
    if (link.getAttribute('href') !== href) {
      link.setAttribute('href', href);
      discardInstallPrompt();
    }
    // A business page names itself once it has loaded (see BusinessPage).
    if (!href.startsWith('/b/')) setHomeScreenTitle('9line');
  }, [pathname]);
}
