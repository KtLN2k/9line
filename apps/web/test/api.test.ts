import { env } from 'cloudflare:workers';
import { type ApiErrorBody, HealthResponse, PublicBusiness } from '@9line/shared';
import { describe, expect, it } from 'vitest';
import { app } from '../worker/index';
import { assets, call } from './helpers';

describe('GET /api/v1/health', () => {
  it('reports ok without leaking configuration', async () => {
    const res = await call('/api/v1/health');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(HealthResponse.parse(body).status).toBe('ok');
    const text = JSON.stringify(body);
    for (const leak of ['APP_ENV', 'test', 'DB', 'database_id', 'secret', 'version']) {
      expect(text).not.toContain(leak);
    }
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});

describe('GET /api/v1/public/businesses/:slug', () => {
  it('returns a published business with active, non-archived services in order', async () => {
    const res = await call('/api/v1/public/businesses/demo-barber');
    expect(res.status).toBe(200);
    const { business } = (await res.json()) as { business: unknown };
    const b = PublicBusiness.parse(business);
    expect(b.name).toBe('מספרת הדוגמה');
    expect(b.isDemo).toBe(true);
    expect(b.bookingEnabled).toBe(false);
    expect(b.services.map((s) => s.id)).toEqual(['demo-svc-1', 'demo-svc-2', 'demo-svc-3', 'demo-svc-4']);
    expect(b.services[0]).toMatchObject({ priceAgorot: 9000, durationMinutes: 45, priceIsFrom: false });
    expect(b.hours.filter((h) => h.weekday === 6)).toEqual([]);
    expect(b.hours.filter((h) => h.weekday === 0)).toHaveLength(2);
  });

  it('never exposes internal ids or tenant fields', async () => {
    const res = await call('/api/v1/public/businesses/demo-barber');
    const text = await res.text();
    expect(text).not.toContain('demo-biz-1');
    expect(text).not.toContain('business_id');
  });

  it('is case-insensitive on the slug', async () => {
    expect((await call('/api/v1/public/businesses/Demo-Barber')).status).toBe(200);
  });

  it.each([
    ['draft', 'demo-draft'],
    ['unknown', 'no-such-business'],
    ['reserved/invalid', 'admin'],
    ['invalid characters', '%D7%9E%D7%A1%D7%A4%D7%A8%D7%94'],
  ])('404 for %s', async (_label, slug) => {
    const res = await call(`/api/v1/public/businesses/${slug}`);
    expect(res.status).toBe(404);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.traceId).toBe(res.headers.get('x-trace-id'));
  });

  it('hides suspended businesses', async () => {
    await env.DB.prepare(`UPDATE businesses SET status = 'suspended' WHERE id = 'demo-biz-1'`).run();
    expect((await call('/api/v1/public/businesses/demo-barber')).status).toBe(404);
  });
});

describe('cross-cutting', () => {
  it('unknown API routes return JSON 404', async () => {
    const res = await call('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
  });

  it('sets security headers and CSP outside development', async () => {
    const res = await call('/api/v1/health');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('content-security-policy')).toContain("script-src 'self'");
    // HSTS only over HTTPS: a plain-http answer must not carry it.
    expect(res.headers.get('strict-transport-security')).toBeNull();
    const secure = await app.fetch(new Request('https://9line.example/api/v1/health'), {
      ...env,
      ASSETS: assets,
    });
    expect(secure.headers.get('strict-transport-security')).toBe('max-age=31536000');
  });
});

describe('schema guards', () => {
  it('rejects a service duration that is not a multiple of 5 minutes', async () => {
    await expect(
      env.DB.prepare(
        `INSERT INTO services (id, business_id, name, duration_minutes, price_agorot, created_at, updated_at)
         VALUES ('bad', 'demo-biz-1', 'x', 42, 100, 0, 0)`,
      ).run(),
    ).rejects.toThrow(/CHECK/);
  });

  it('booking_reservations rejects two bookings on the same staff tick (ADR-0002)', async () => {
    const now = Date.now();
    const insertBooking = (id: string) =>
      env.DB.prepare(
        `INSERT INTO bookings (id, business_id, confirmation_code, customer_id, staff_id, service_id, service_name,
           price_agorot, duration_minutes, starts_at, ends_at, source, created_at, updated_at)
         VALUES (?1, 'demo-biz-1', ?1, 'demo-cust', 'demo-staff-1', 'demo-svc-1', 'תספורת', 9000, 45, ?2, ?3, 'online', ?2, ?2)`,
      ).bind(id, now, now + 45 * 60_000);
    const reserve = (id: string, tick: number) =>
      env.DB.prepare(
        `INSERT INTO booking_reservations (business_id, resource_id, tick, booking_id) VALUES ('demo-biz-1', 'demo-staff-1', ?2, ?1)`,
      ).bind(id, tick);

    await env.DB.prepare(
      `INSERT INTO customers (id, business_id, name, phone_e164, created_at, updated_at) VALUES ('demo-cust', 'demo-biz-1', 'לקוח', '+972500000000', 0, 0)`,
    ).run();
    const tick = Math.floor(now / 300_000);
    await env.DB.batch([insertBooking('b1'), reserve('b1', tick), reserve('b1', tick + 1)]);

    // Second booking overlapping on tick+1: whole batch must roll back, including the booking row.
    await expect(
      env.DB.batch([insertBooking('b2'), reserve('b2', tick + 1), reserve('b2', tick + 2)]),
    ).rejects.toThrow(/UNIQUE/);
    const b2 = await env.DB.prepare(`SELECT id FROM bookings WHERE id = 'b2'`).first();
    expect(b2).toBeNull();
    const ticks = await env.DB.prepare(`SELECT COUNT(*) AS n FROM booking_reservations`).first<{
      n: number;
    }>();
    expect(ticks?.n).toBe(2);
  });
});
