import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { runScheduled } from '../worker/index';
import { Client, localDatePlus, setupBusiness } from './helpers';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0';

async function makeAdmin(client: Client, email: string) {
  await env.DB.prepare('UPDATE users SET is_super_admin = 1 WHERE email = ?1').bind(email).run();
  return client;
}

async function event(slug: string, name: string, ua: string, client = new Client()) {
  return client.req(
    'POST',
    `/api/v1/public/businesses/${slug}/events`,
    { event: name },
    { 'user-agent': ua },
  );
}

async function publicBooking(slug: string, serviceId: string, phone: string, ua: string) {
  const date = localDatePlus(2);
  const days = (await (
    await new Client().get(
      `/api/v1/public/businesses/${slug}/availability?serviceId=${serviceId}&from=${date}&days=1`,
    )
  ).json()) as { days: { slots: { startsAt: number }[] }[] };
  const startsAt = days.days[0]?.slots[0]?.startsAt ?? 0;
  return new Client().req(
    'POST',
    `/api/v1/public/businesses/${slug}/bookings`,
    { serviceId, startsAt, name: 'לקוח בדיקה', phone, idempotencyKey: `k-${phone}`, consent: true },
    { 'user-agent': ua },
  );
}

describe('privacy-preserving page analytics', () => {
  it('counts views, starts and completed bookings by device, and stores nothing about visitors', async () => {
    const b = await setupBusiness('analytics-counts');
    for (let i = 0; i < 3; i++) expect((await event(b.slug, 'page_view', IPHONE)).status).toBe(204);
    await event(b.slug, 'page_view', DESKTOP);
    await event(b.slug, 'booking_started', IPHONE);
    // Unknown events, unknown pages and the owner's own visits are not counted, and look the same.
    expect((await event(b.slug, 'ad_click', IPHONE)).status).toBe(204);
    expect((await event('no-such-business', 'page_view', IPHONE)).status).toBe(204);
    expect((await event(b.slug, 'page_view', IPHONE, b.client)).status).toBe(204);
    expect((await publicBooking(b.slug, b.serviceId, '0521110001', IPHONE)).status).toBe(201);

    const res = await b.client.get(`/api/v1/biz/${b.businessId}/analytics?days=7`);
    expect(res.status).toBe(200);
    const { analytics } = (await res.json()) as {
      analytics: {
        totals: Record<string, number>;
        byDevice: Record<string, Record<string, number>>;
        conversion: number;
        series: unknown[];
      };
    };
    expect(analytics.totals).toEqual({ page_view: 4, booking_started: 1, booking_completed: 1 });
    expect(analytics.byDevice.mobile).toEqual({ page_view: 3, booking_started: 1, booking_completed: 1 });
    expect(analytics.conversion).toBeCloseTo(0.25);
    expect(analytics.series).toHaveLength(7);

    // The table holds only counters: no IP, user agent, phone, name or any identifier.
    const rows = await env.DB.prepare('SELECT * FROM daily_analytics WHERE business_id = ?1')
      .bind(b.businessId)
      .all<Record<string, unknown>>();
    expect(Object.keys(rows.results[0] ?? {}).sort()).toEqual([
      'business_id',
      'day',
      'dimension',
      'metric',
      'value',
    ]);
    const dump = JSON.stringify(rows.results);
    expect(dump).not.toMatch(/iPhone|Windows|0521110001|לקוח|10\.0\./);
    expect(new Set(rows.results.map((r) => r.dimension))).toEqual(new Set(['mobile', 'desktop']));

    // Another owner cannot read these numbers.
    const other = await setupBusiness('analytics-other');
    expect((await other.client.get(`/api/v1/biz/${b.businessId}/analytics`)).status).toBe(404);
  });
});

describe('super admin', () => {
  it('is enforced on the server for every admin route', async () => {
    const owner = await setupBusiness('admin-guard');
    for (const path of ['/stats', '/health', '/businesses', '/audit'])
      expect((await owner.client.get(`/api/v1/admin${path}`)).status).toBe(403);
    expect(
      (await owner.client.post(`/api/v1/admin/businesses/${owner.businessId}/suspend`, { reason: 'בדיקה' }))
        .status,
    ).toBe(403);
    expect((await new Client().get('/api/v1/admin/stats')).status).toBe(401);
  });

  it('reports platform metrics, system health without secrets, and audits suspensions', async () => {
    const target = await setupBusiness('admin-target');
    const quiet = await setupBusiness('admin-quiet');
    const adminUser = await setupBusiness('admin-self');
    const admin = await makeAdmin(adminUser.client, adminUser.email);
    expect((await publicBooking(target.slug, target.serviceId, '0521110002', DESKTOP)).status).toBe(201);
    await runScheduled(env as unknown as Env);

    const stats = (await (await admin.get('/api/v1/admin/stats')).json()) as {
      stats: Record<string, number>;
      cancelRate: number | null;
      analytics: { totals: Record<string, number> };
    };
    expect(stats.stats.bookingsToday).toBeGreaterThanOrEqual(1);
    expect(stats.stats.bookingsMonth).toBeGreaterThanOrEqual(stats.stats.bookingsWeek ?? 0);
    expect(stats.stats.publishedBusinesses).toBeGreaterThanOrEqual(3);
    expect(stats.stats.activeBusinesses).toBeGreaterThanOrEqual(1);
    expect(stats.cancelRate).not.toBeNull();
    expect(stats.analytics.totals.booking_completed).toBeGreaterThanOrEqual(1);

    const healthRes = await admin.get('/api/v1/admin/health');
    expect(healthRes.status).toBe(200);
    const healthText = await healthRes.text();
    const health = JSON.parse(healthText) as {
      services: Record<string, boolean>;
      queue: Record<string, number>;
      cron: { lastRunAt: number; lastOkAt: number; runs: number } | null;
    };
    expect(typeof health.services.email).toBe('boolean');
    expect(health.cron?.runs).toBeGreaterThanOrEqual(1);
    expect(health.cron?.lastOkAt).toBe(health.cron?.lastRunAt);
    // Flags and counts only: no key material, tokens or personal data.
    expect(healthText).not.toMatch(/key|token|secret|@|05\d{8}/i);

    // Filters: "inactive" = published with no bookings in 30 days.
    const list = async (q: string) =>
      (
        (await (await admin.get(`/api/v1/admin/businesses?${q}`)).json()) as {
          businesses: { id: string; status: string; lastActivityAt: number; bookingsMonth: number }[];
        }
      ).businesses;
    const inactive = await list('status=inactive&q=admin-');
    expect(inactive.map((x) => x.id)).toContain(quiet.businessId);
    expect(inactive.map((x) => x.id)).not.toContain(target.businessId);
    const found = (await list('q=admin-target')).find((x) => x.id === target.businessId);
    expect(found?.bookingsMonth).toBe(1);
    expect(found?.lastActivityAt).toBeGreaterThan(0);

    // Suspend needs a reason, takes the page down and is written to the audit log.
    expect(
      (await admin.post(`/api/v1/admin/businesses/${target.businessId}/suspend`, { reason: '' })).status,
    ).toBe(400);
    expect(
      (await admin.post(`/api/v1/admin/businesses/${target.businessId}/suspend`, { reason: 'דיווח על ספאם' }))
        .status,
    ).toBe(200);
    expect((await new Client().get(`/api/v1/public/businesses/${target.slug}`)).status).toBe(404);
    expect((await list('status=suspended&q=admin-target')).map((x) => x.id)).toEqual([target.businessId]);
    expect((await admin.post(`/api/v1/admin/businesses/${target.businessId}/unsuspend`)).status).toBe(200);
    const audit = await env.DB.prepare(
      `SELECT action FROM audit_logs WHERE target_id = ?1 AND action LIKE 'admin.%' ORDER BY created_at`,
    )
      .bind(target.businessId)
      .all<{ action: string }>();
    expect(audit.results.map((r) => r.action)).toEqual([
      'admin.business_suspend',
      'admin.business_unsuspend',
    ]);
  });
});
