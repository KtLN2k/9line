import { env } from 'cloudflare:workers';
import { SAMPLE_SLUG } from '@9line/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { adsenseConfig, adsTxt } from '../worker/lib/adsense';
import { CONTENT_SECURITY_POLICY } from '../worker/lib/security';
import { Client, call, setupBusiness, type TestEnv } from './helpers';

const ADS: TestEnv = { ADSENSE_CLIENT: 'ca-pub-1234567890123456', ADSENSE_SLOT_BUSINESS: '9876543210' };

/** A shell like Vite's built index.html: a module script and a module preload. */
const BUILT_SHELL = `<!doctype html><html><head><title>9line</title><meta name="description" content="d"><script type="module" crossorigin src="/assets/index.js"></script><link rel="modulepreload" crossorigin href="/assets/vendor.js"><link rel="stylesheet" href="/assets/index.css"></head><body><div id="root"></div></body></html>`;
const builtAssets = {
  fetch: async () => new Response(BUILT_SHELL, { headers: { 'content-type': 'text/html' } }),
} as unknown as Fetcher;

async function setAds(flag: 0 | 1, placement: 0 | 1 = 1) {
  await env.DB.batch([
    env.DB.prepare(`UPDATE feature_flags SET enabled = ?1 WHERE key = 'ads_external_provider'`).bind(flag),
    env.DB.prepare(`UPDATE ad_placements SET is_enabled = ?1 WHERE key = 'business_after_services'`).bind(
      placement,
    ),
    env.DB.prepare(`UPDATE feature_flags SET enabled = 0 WHERE key = 'ads_house'`),
  ]);
}

async function setLanding(on: 0 | 1) {
  await env.DB.prepare(`UPDATE ad_placements SET is_enabled = ?1 WHERE key = 'landing_page'`).bind(on).run();
}

afterEach(async () => {
  await setAds(0, 0);
  await setLanding(0);
});

describe('AdSense config', () => {
  it('accepts only well-formed publisher and slot ids', () => {
    expect(adsenseConfig(ADS)).toEqual({ client: 'ca-pub-1234567890123456', slot: '9876543210' });
    expect(adsenseConfig({ ...ADS, ADSENSE_CLIENT: 'pub-123' })).toBeNull();
    expect(adsenseConfig({ ...ADS, ADSENSE_CLIENT: 'ca-pub-1234567890"<x>' })).toBeNull();
    expect(adsenseConfig({ ...ADS, ADSENSE_SLOT_BUSINESS: 'abc' })).toBeNull();
    expect(adsenseConfig({})).toBeNull();
  });

  it('serves ads.txt only once the publisher id is set', async () => {
    expect((await call('/ads.txt')).status).toBe(404);
    const res = await call('/ads.txt', undefined, ADS);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
    expect(adsTxt({ ADSENSE_CLIENT: 'nope' })).toBeNull();
  });
});

describe('business page with Google ads', () => {
  it('keeps the strict policy while any switch is off', async () => {
    const { slug } = await setupBusiness('ads-off-biz');
    for (const [flag, placement, cfg] of [
      [0, 1, ADS],
      [1, 0, ADS],
      [1, 1, {}],
    ] as const) {
      await setAds(flag, placement);
      const res = await call(`/b/${slug}`, undefined, { ...cfg, ASSETS: builtAssets });
      expect(res.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
      const html = await res.text();
      expect(html).not.toContain('9line-ads');
      expect(html).not.toContain('nonce=');
    }
  });

  it('opens a nonce-based policy on the business page only, with every app script stamped', async () => {
    const { slug } = await setupBusiness('ads-on-biz');
    await setAds(1);
    const res = await call(`/b/${slug}`, undefined, { ...ADS, ASSETS: builtAssets });
    expect(res.status).toBe(200);
    const csp = res.headers.get('content-security-policy') ?? '';
    const nonce = /'nonce-([A-Za-z0-9_-]+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get('cache-control')).toBe('no-store');
    const html = await res.text();
    expect(html).toContain('<meta name="9line-ads" content="on">');
    expect(html).toContain(`<script type="module" crossorigin src="/assets/index.js" nonce="${nonce}">`);
    expect(html).toContain(
      `<link rel="modulepreload" crossorigin href="/assets/vendor.js" nonce="${nonce}">`,
    );
    // A fresh nonce on every load.
    const again = (await call(`/b/${slug}`, undefined, { ...ADS, ASSETS: builtAssets })).headers.get(
      'content-security-policy',
    );
    expect(again).not.toContain(nonce);

    // Every other page keeps the strict policy, ads or not.
    for (const path of [
      '/',
      '/app',
      '/login',
      `/b/${slug}?book=1`,
      `/b/${slug}/unsupported`,
      '/m/some-token',
      '/api/v1/public/ads?placement=booking_confirmation&category=barber',
    ]) {
      const other = await call(path, undefined, { ...ADS, ASSETS: builtAssets });
      expect(other.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
    }
    const signedIn = await call(
      `/b/${slug}`,
      { headers: { Cookie: 'nl_session=abc; __Host-nl_session=abc' } },
      { ...ADS, ASSETS: builtAssets },
    );
    expect(signedIn.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
  });

  it('never opens the policy on the demo or sample pages', async () => {
    await setAds(1);
    for (const slug of ['demo-barber', SAMPLE_SLUG]) {
      const res = await call(`/b/${slug}`, undefined, { ...ADS, ASSETS: builtAssets });
      expect(res.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
      expect(await res.text()).not.toContain('9line-ads');
    }
  });
});

/** Like the real ASSETS binding: the response's headers cannot be changed. */
const lockedAssets = {
  fetch: async () => {
    const res = new Response(BUILT_SHELL, { headers: { 'content-type': 'text/html' } });
    const locked = () => {
      throw new TypeError("Can't modify immutable headers.");
    };
    const headers = new Proxy(res.headers, {
      get(target, prop) {
        if (prop === 'set' || prop === 'append' || prop === 'delete') return locked;
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    return new Proxy(res, {
      get(target, prop) {
        if (prop === 'headers') return headers;
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  },
} as unknown as Fetcher;

describe('home page with Google ads', () => {
  it('serves the home page with ads off even though asset headers are locked', async () => {
    await setLanding(0);
    const res = await call('/', undefined, { ASSETS: lockedAssets });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
    expect(await res.text()).toContain('<div id="root">');
  });

  it('keeps the static page and the strict policy until its own spot is switched on', async () => {
    await setAds(1); // business pages on, home page still off
    for (const [flag, landing, cfg] of [
      [1, 0, ADS],
      [0, 1, ADS],
      [1, 1, {}],
    ] as const) {
      await setAds(flag);
      await setLanding(landing);
      const res = await call('/', undefined, { ...cfg, ASSETS: builtAssets });
      expect(res.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
      const html = await res.text();
      expect(html).not.toContain('9line-ads');
      expect(html).not.toContain('nonce=');
    }
  });

  it('opens the nonce-based policy on the home page and keeps its title', async () => {
    await setAds(1, 0);
    await setLanding(1);
    const res = await call('/', undefined, { ...ADS, ASSETS: builtAssets });
    const csp = res.headers.get('content-security-policy') ?? '';
    const nonce = /'nonce-([A-Za-z0-9_-]+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(res.headers.get('cache-control')).toBe('no-store');
    const html = await res.text();
    expect(html).toContain('<title>9line</title>');
    expect(html).toContain('<meta name="9line-ads" content="on">');
    expect(html).toContain(`src="/assets/index.js" nonce="${nonce}"`);
    // Business pages follow their own switch, which is off here.
    const { slug } = await setupBusiness('ads-landing-only');
    const biz = await call(`/b/${slug}`, undefined, { ...ADS, ASSETS: builtAssets });
    expect(biz.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
  });

  it('offers the home-page unit, its own slot when set', async () => {
    await setAds(1, 0);
    const web = new Client();
    web.env = ADS;
    const q = '/api/v1/public/ads?placement=landing_page';
    expect(await (await web.get(q)).json()).toEqual({ ad: null });
    await setLanding(1);
    expect(await (await web.get(q)).json()).toEqual({
      ad: null,
      adsense: { client: 'ca-pub-1234567890123456', slot: '9876543210' },
    });
    web.env = { ...ADS, ADSENSE_SLOT_LANDING: '5555555555' };
    expect(await (await web.get(q)).json()).toEqual({
      ad: null,
      adsense: { client: 'ca-pub-1234567890123456', slot: '5555555555' },
    });
  });
});

describe('GET /public/ads with Google ads', () => {
  const q = (placement: string) => `/api/v1/public/ads?placement=${placement}&category=barber`;

  it('offers the AdSense unit for the business-page slot only, and only when switched on', async () => {
    const web = new Client();
    web.env = ADS;
    expect(await (await web.get(q('business_after_services'))).json()).toEqual({ ad: null });
    await setAds(1);
    expect(await (await web.get(q('business_after_services'))).json()).toEqual({
      ad: null,
      adsense: { client: 'ca-pub-1234567890123456', slot: '9876543210' },
    });
    // The booking confirmation is part of booking: never Google ads there.
    expect(await (await web.get(q('booking_confirmation'))).json()).toEqual({ ad: null });
  });

  it('never offers Google web ads to the iOS/Android app', async () => {
    await setAds(1);
    const res = await call(
      q('business_after_services'),
      { headers: { origin: 'capacitor://localhost' } },
      ADS,
    );
    expect(await res.json()).toEqual({ ad: null });
  });
});

describe('admin AdSense switch', () => {
  it('turns on only once configured; turning off always works and is audited', async () => {
    const { client, email } = await setupBusiness('ads-admin-biz');
    await env.DB.prepare('UPDATE users SET is_super_admin = 1 WHERE email = ?1').bind(email).run();
    let res = await client.get('/api/v1/admin/ads');
    expect(((await res.json()) as { adsenseConfigured: boolean }).adsenseConfigured).toBe(false);
    expect((await client.post('/api/v1/admin/ads/external', { enabled: true })).status).toBe(400);
    expect((await client.post('/api/v1/admin/ads/external', { enabled: false })).status).toBe(200);

    client.env = ADS;
    res = await client.get('/api/v1/admin/ads');
    expect(((await res.json()) as { adsenseConfigured: boolean }).adsenseConfigured).toBe(true);
    expect((await client.post('/api/v1/admin/ads/external', { enabled: true })).status).toBe(200);
    const flag = await env.DB.prepare(
      `SELECT enabled FROM feature_flags WHERE key = 'ads_external_provider'`,
    ).first<{
      enabled: number;
    }>();
    expect(flag?.enabled).toBe(1);
    const audit = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'admin.ads_external'`,
    ).first<{ n: number }>();
    expect(audit?.n).toBeGreaterThanOrEqual(2);
  });

  it('is for platform admins only', async () => {
    const { client } = await setupBusiness('ads-admin-denied');
    client.env = ADS;
    expect((await client.post('/api/v1/admin/ads/external', { enabled: true })).status).toBe(403);
  });
});
