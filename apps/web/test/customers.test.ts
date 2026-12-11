import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { setupBusiness } from './helpers';

interface Row {
  id: string;
  name: string;
  visits: number;
  lastVisit: number | null;
  nextVisit: number | null;
}

describe('owner customers', () => {
  it('filters by upcoming, recent and inactive, counting only real visits', async () => {
    const b = await setupBusiness('cust-filters');
    const DAY = 86_400_000;
    const now = Date.now();
    // Three customers with bookings written directly: past dates cannot be booked through the API.
    const add = async (id: string, name: string, phone: string, bookings: [number, string][]) => {
      await env.DB.prepare(
        'INSERT INTO customers (id, business_id, name, phone_e164, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, 0)',
      )
        .bind(id, b.businessId, name, phone)
        .run();
      for (const [i, [at, status]] of bookings.entries()) {
        await env.DB.prepare(
          `INSERT INTO bookings (id, business_id, customer_id, service_id, staff_id, service_name, price_agorot,
             duration_minutes, starts_at, ends_at, status, source, confirmation_code, created_at, updated_at)
           SELECT ?1, ?2, ?3, ?4, (SELECT id FROM staff WHERE business_id = ?2 LIMIT 1), 'תספורת', 8000, 60, ?5, ?5 + 3600000, ?6, 'manual', ?7, 0, 0`,
        )
          .bind(`${id}-b${i}`, b.businessId, id, b.serviceId, at, status, `${id}${i}`.slice(-6).toUpperCase())
          .run();
      }
    };
    await add('c-up', 'עם תור', '+972521110001', [
      [now - 10 * DAY, 'completed'],
      [now + 2 * DAY, 'confirmed'],
    ]);
    await add('c-recent', 'ביקרה לאחרונה', '+972521110002', [
      [now - 5 * DAY, 'completed'],
      [now - 3 * DAY, 'no_show'],
    ]);
    await add('c-old', 'לא ביקר מזמן', '+972521110003', [
      [now - 200 * DAY, 'completed'],
      [now - 120 * DAY, 'canceled'],
    ]);
    const list = async (f: string) =>
      (
        (await (await b.client.get(`/api/v1/biz/${b.businessId}/customers?f=${f}`)).json()) as {
          customers: Row[];
        }
      ).customers;

    const all = await list('all');
    const byId = new Map(all.map((c) => [c.id, c]));
    expect(byId.get('c-up')).toMatchObject({ visits: 1 });
    expect(byId.get('c-up')?.nextVisit).toBeGreaterThan(now);
    expect(byId.get('c-recent')).toMatchObject({ visits: 1, nextVisit: null }); // no-show is not a visit
    expect(byId.get('c-old')).toMatchObject({ visits: 1, nextVisit: null }); // canceled is not a visit

    expect((await list('upcoming')).map((c) => c.id)).toEqual(['c-up']);
    expect((await list('recent')).map((c) => c.id).sort()).toEqual(['c-recent', 'c-up']);
    expect((await list('inactive')).map((c) => c.id)).toEqual(['c-old']);
    // Unknown filter values fall back to everyone.
    expect((await list('bogus')).length).toBe(all.length);
  });
});
