import { Hono } from 'hono';
import type { AppEnv } from '../lib/types';

/**
 * Files that let the iOS and Android apps open 9line links themselves (Universal Links / App Links).
 * Served only when the app's ids are configured; otherwise 404, never a placeholder.
 * Only owner-side paths open the app: public business pages and customers' manage links stay on the web,
 * because customers book without the app.
 */
export const wellKnown = new Hono<AppEnv>();

export const APP_LINK_PATHS = ['/app', '/app/*', '/verify-email', '/reset-password', '/login', '/register'];

wellKnown.get('/.well-known/apple-app-site-association', (c) => {
  const team = c.env.APPLE_TEAM_ID?.trim();
  const bundle = c.env.APPLE_BUNDLE_ID?.trim();
  if (!team || !bundle) return c.notFound();
  const appId = `${team}.${bundle}`;
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json({
    applinks: { details: [{ appIDs: [appId], components: APP_LINK_PATHS.map((p) => ({ '/': p })) }] },
    webcredentials: { apps: [appId] },
  });
});

wellKnown.get('/.well-known/assetlinks.json', (c) => {
  const pkg = c.env.ANDROID_PACKAGE_NAME?.trim();
  const prints = (c.env.ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  if (!pkg || prints.length === 0) return c.notFound();
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json([
    {
      relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],
      target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: prints },
    },
  ]);
});
