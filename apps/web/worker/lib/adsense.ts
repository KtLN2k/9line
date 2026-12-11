import type { AppEnv } from './types';

type Bindings = AppEnv['Bindings'];

/**
 * Google AdSense on two website pages only: the public business pages (/b/:slug) and the home page (/).
 * Never on management screens, sign-in, the booking confirmation, or inside the iOS/Android app.
 *
 * Three switches must all be on before a single Google script is allowed on a page:
 *  1. ADSENSE_CLIENT and the page's slot are configured (vars, not secrets: they are public ids),
 *  2. the platform admin turned on the `ads_external_provider` flag,
 *  3. that page's placement (`business_after_services` or `landing_page`) is enabled.
 */
export type GooglePlacement = 'business_after_services' | 'landing_page';
export interface AdsenseConfig {
  client: string;
  slot: string;
}

const CLIENT_RE = /^ca-pub-\d{10,20}$/;
const SLOT_RE = /^\d{5,20}$/;

export function adsenseConfig(
  env: Pick<Bindings, 'ADSENSE_CLIENT' | 'ADSENSE_SLOT_BUSINESS' | 'ADSENSE_SLOT_LANDING'>,
  placement: GooglePlacement = 'business_after_services',
): AdsenseConfig | null {
  const client = env.ADSENSE_CLIENT?.trim();
  // The home page may have its own ad unit; without one it reuses the business-page unit.
  const slot =
    (placement === 'landing_page' ? env.ADSENSE_SLOT_LANDING?.trim() : undefined) ||
    env.ADSENSE_SLOT_BUSINESS?.trim();
  if (!client || !slot || !CLIENT_RE.test(client) || !SLOT_RE.test(slot)) return null;
  return { client, slot };
}

/** The AdSense config for a page when all three switches are on, otherwise null. */
export async function externalAdsOn(
  env: Bindings,
  placement: GooglePlacement = 'business_after_services',
): Promise<AdsenseConfig | null> {
  const cfg = adsenseConfig(env, placement);
  if (!cfg) return null;
  const gate = await env.DB.prepare(
    `SELECT (SELECT enabled FROM feature_flags WHERE key = 'ads_external_provider') AS flag,
            (SELECT is_enabled FROM ad_placements WHERE key = ?1) AS placement`,
  )
    .bind(placement)
    .first<{ flag: number | null; placement: number | null }>();
  return gate?.flag && gate.placement ? cfg : null;
}

/** ads.txt line for the publisher, or null when AdSense is not configured. */
export function adsTxt(env: Pick<Bindings, 'ADSENSE_CLIENT'>): string | null {
  const client = env.ADSENSE_CLIENT?.trim();
  if (!client || !CLIENT_RE.test(client)) return null;
  return `google.com, ${client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`;
}

/**
 * Strict, nonce-based policy as Google documents for AdSense (support.google.com/adsense/answer/16283098),
 * sent ONLY on a business page or the home page whose ads are switched on. Every other response keeps CONTENT_SECURITY_POLICY.
 * 'unsafe-inline' and https: are ignored by browsers that understand nonces and 'strict-dynamic';
 * they are the fallback Google asks for in older browsers.
 */
export function adsPageCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline' 'unsafe-eval' https:`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self'",
    "connect-src 'self' https:",
    'frame-src https:',
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(
    /[+/=]/g,
    (ch) => ({ '+': '-', '/': '_', '=': '' })[ch] ?? '',
  );
}
