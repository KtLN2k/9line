import { env } from 'cloudflare:workers';
import type { ApiErrorBody, PublicBusiness } from '@9line/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Client, localDatePlus, setupBusiness } from './helpers';

type Days = { days: { date: string; slots: { startsAt: number; staffIds: string[] }[] }[] };

let n = 0;
function booking(serviceId: string, startsAt: number, extra: Record<string, unknown> = {}) {
  n += 1;
  return {
    serviceId,
    startsAt,
    name: 'לקוחה משולבת',
    phone: `05${String(30000000 + n).padStart(8, '0')}`,
    idempotencyKey: `combo-${Date.now()}-${n}`,
    consent: true,
    ...extra,
  };
}

describe('combined visit (several services in one booking)', () => {
  let biz: Awaited<ReturnType<typeof setupBusiness>>;
  let manicure: string;
  let pedicure: string;
  let solo: string;
  const date = localDatePlus(4);

  async function service(name: string, durationMinutes: number, priceAgorot: number, combinable: boolean) {
    const res = await biz.client.post(`/api/v1/biz/${biz.businessId}/services`, {
      name,
      durationMinutes,
      priceAgorot,
      combinable,
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  }

  async function slots(ids: string[]) {
    const [main, ...rest] = ids;
    const q = rest.length ? `&addOnIds=${rest.join(',')}` : '';
    const res = await new Client().get(
      `/api/v1/public/businesses/${biz.slug}/availability?serviceId=${main}${q}&from=${date}&days=1`,
    );
    return { status: res.status, slots: res.ok ? (((await res.json()) as Days).days[0]?.slots ?? []) : [] };
  }

  beforeAll(async () => {
    biz = await setupBusiness('combo-test', { durationMinutes: 60 });
    // The setup service (תספורת, 60 min) is made combinable too.
    const res = await biz.client.patch(`/api/v1/biz/${biz.businessId}/services/${biz.serviceId}`, {
      name: 'לק ג׳ל',
      durationMinutes: 60,
      priceAgorot: 12000,
      combinable: true,
    });
    expect(res.status).toBe(200);
    manicure = await service('מניקור', 30, 8000, true);
    pedicure = await service('פדיקור', 45, 14000, true);
    solo = await service('מבנה אנטומי', 75, 16000, false);
  });

  it('the public page says which services can be combined', async () => {
    const res = await new Client().get(`/api/v1/public/businesses/${biz.slug}`);
    const { business } = (await res.json()) as { business: PublicBusiness };
    const byName = Object.fromEntries(business.services.map((s) => [s.name, s.combinable]));
    expect(byName).toMatchObject({ 'לק ג׳ל': true, מניקור: true, פדיקור: true, 'מבנה אנטומי': false });
  });

  it('owner service list keeps the flag', async () => {
    const res = await biz.client.get(`/api/v1/biz/${biz.businessId}/services`);
    const { services } = (await res.json()) as { services: { id: string; combinable: boolean }[] };
    expect(services.find((s) => s.id === manicure)?.combinable).toBe(true);
    expect(services.find((s) => s.id === solo)?.combinable).toBe(false);
  });

  it('availability for a combined visit uses the total length (60 + 30 = 90 minutes)', async () => {
    const single = await slots([biz.serviceId]);
    const combo = await slots([biz.serviceId, manicure]);
    expect(combo.status).toBe(200);
    const fmt = (ms: number) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jerusalem',
        hour: '2-digit',
        minute: '2-digit',
      }).format(ms);
    // Open 09:00–17:00: a 60-minute visit can start at 16:00, a 90-minute one at 15:30 at the latest.
    expect(fmt(single.slots.at(-1)?.startsAt ?? 0)).toBe('16:00');
    expect(fmt(combo.slots.at(-1)?.startsAt ?? 0)).toBe('15:30');
  });

  it('books one row with the joined name, summed price and the whole duration reserved', async () => {
    const { slots: s } = await slots([biz.serviceId, manicure, pedicure]);
    const target = s[2];
    if (!target) throw new Error('no slot');
    const res = await new Client().post(
      `/api/v1/public/businesses/${biz.slug}/bookings`,
      booking(biz.serviceId, target.startsAt, { addOnIds: [manicure, pedicure] }),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      booking: { id: string; serviceName: string; priceAgorot: number; startsAt: number; endsAt: number };
    };
    expect(body.booking.serviceName).toBe('לק ג׳ל + מניקור + פדיקור');
    expect(body.booking.priceAgorot).toBe(12000 + 8000 + 14000);
    expect(body.booking.endsAt - body.booking.startsAt).toBe(135 * 60_000);

    const row = await env.DB.prepare(
      'SELECT service_id, service_name, price_agorot, duration_minutes, ends_at - starts_at AS len FROM bookings WHERE id = ?1',
    )
      .bind(body.booking.id)
      .first<{
        service_id: string;
        service_name: string;
        price_agorot: number;
        duration_minutes: number;
        len: number;
      }>();
    expect(row).toMatchObject({
      service_id: biz.serviceId,
      service_name: 'לק ג׳ל + מניקור + פדיקור',
      price_agorot: 34000,
      duration_minutes: 135,
      len: 135 * 60_000,
    });

    // The whole 135 minutes are taken: a single service can't start 2 hours in.
    const after = (await slots([biz.serviceId])).slots.map((x) => x.startsAt);
    expect(after).not.toContain(target.startsAt + 120 * 60_000);
    expect(after).toContain(target.startsAt + 135 * 60_000);
  });

  it('only reschedules a combined visit to staff who can perform every booked service', async () => {
    const staffBase = `/api/v1/biz/${biz.businessId}/staff`;
    const staffResponse = await biz.client.post(staffBase, { displayName: 'שירות ראשי בלבד' });
    expect(staffResponse.status).toBe(201);
    const { id: mainOnly } = (await staffResponse.json()) as { id: string };
    expect(
      (await biz.client.put(`${staffBase}/${mainOnly}/services`, { serviceIds: [biz.serviceId] })).status,
    ).toBe(200);

    const customer = new Client();
    const target = (await slots([biz.serviceId, manicure])).slots[0];
    if (!target) throw new Error('no combined slot');
    expect(target.staffIds).not.toContain(mainOnly);
    const created = await customer.post(
      `/api/v1/public/businesses/${biz.slug}/bookings`,
      booking(biz.serviceId, target.startsAt, { addOnIds: [manicure] }),
    );
    expect(created.status).toBe(201);
    const { booking: visit, manageToken } = (await created.json()) as {
      booking: { id: string };
      manageToken: string;
    };

    const moveDate = localDatePlus(5);
    const publicManage = `/api/v1/public/manage/${manageToken}`;
    const open = await customer.get(`${publicManage}/availability?from=${moveDate}&days=1`);
    expect(open.status).toBe(200);
    const available = ((await open.json()) as Days).days[0]?.slots ?? [];
    expect(available.length).toBeGreaterThan(0);
    expect(available.every((slot) => !slot.staffIds.includes(mainOnly))).toBe(true);
    const moveTo = available[0]?.startsAt;
    if (moveTo === undefined) throw new Error('no reschedule slot');

    const ownerBase = `/api/v1/biz/${biz.businessId}`;
    const ownerSlots = await biz.client.get(
      `${ownerBase}/availability?date=${moveDate}&serviceId=${biz.serviceId}&staffId=${mainOnly}&excludeBookingId=${visit.id}`,
    );
    expect(ownerSlots.status).toBe(200);
    expect(await ownerSlots.json()).toEqual({ slots: [] });
    const rejected = await biz.client.post(`${ownerBase}/bookings/${visit.id}/reschedule`, {
      startsAt: moveTo,
      staffId: mainOnly,
    });
    expect(rejected.status).toBe(400);
    expect((await customer.post(`${publicManage}/reschedule`, { startsAt: moveTo })).status).toBe(200);
  });

  it('refuses a service the owner did not mark as combinable', async () => {
    const r1 = await slots([biz.serviceId, solo]);
    expect(r1.status).toBe(400);
    const r2 = await slots([solo, manicure]);
    expect(r2.status).toBe(400);
    const { slots: s } = await slots([biz.serviceId]);
    const res = await new Client().post(
      `/api/v1/public/businesses/${biz.slug}/bookings`,
      booking(biz.serviceId, s[0]?.startsAt ?? 0, { addOnIds: [solo] }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as ApiErrorBody).error.code).toBe('VALIDATION_FAILED');
  });

  it('refuses repeats, unknown ids and more than four services', async () => {
    expect((await slots([biz.serviceId, biz.serviceId])).status).toBe(400);
    expect((await slots([biz.serviceId, 'nope'])).status).toBe(400);
    const { slots: s } = await slots([biz.serviceId]);
    const tooMany = await new Client().post(
      `/api/v1/public/businesses/${biz.slug}/bookings`,
      booking(biz.serviceId, s[0]?.startsAt ?? 0, { addOnIds: [manicure, pedicure, manicure, pedicure] }),
    );
    expect(tooMany.status).toBe(400);
  });

  it("another business's service can't be added", async () => {
    const other = await setupBusiness('combo-other');
    await other.client.patch(`/api/v1/biz/${other.businessId}/services/${other.serviceId}`, {
      name: 'זר',
      durationMinutes: 30,
      priceAgorot: 100,
      combinable: true,
    });
    expect((await slots([biz.serviceId, other.serviceId])).status).toBe(400);
  });

  it('pausing a service from the list keeps it combinable', async () => {
    const res = await biz.client.patch(`/api/v1/biz/${biz.businessId}/services/${pedicure}`, {
      name: 'פדיקור',
      durationMinutes: 45,
      priceAgorot: 14000,
      isActive: false,
      combinable: true,
    });
    expect(res.status).toBe(200);
    // Paused: not bookable, alone or as an add-on.
    expect((await slots([biz.serviceId, pedicure])).status).toBe(400);
  });
});

describe('social links on the business page', () => {
  it('stores handles from links or @names, and the public page returns only the handle', async () => {
    const biz = await setupBusiness('social-test');
    const res = await biz.client.patch(`/api/v1/biz/${biz.businessId}/details`, {
      name: 'עסק social-test',
      category: 'barber',
      instagram: 'https://www.instagram.com/studio.one/?hl=he',
      facebook: 'https://www.facebook.com/StudioOne-Page/',
      tiktok: '@studio_one',
    });
    expect(res.status).toBe(200);
    const pub = await new Client().get(`/api/v1/public/businesses/${biz.slug}`);
    const { business } = (await pub.json()) as { business: PublicBusiness };
    expect(business.instagram).toBe('studio.one');
    expect(business.facebook).toBe('StudioOne-Page');
    expect(business.tiktok).toBe('studio_one');
  });

  it('refuses anything that is not a handle (no arbitrary links)', async () => {
    const biz = await setupBusiness('social-bad');
    for (const [field, value] of [
      ['tiktok', 'https://evil.example/@x'],
      ['facebook', 'javascript:alert(1)'],
      ['instagram', 'not a handle!'],
    ] as const) {
      const res = await biz.client.patch(`/api/v1/biz/${biz.businessId}/details`, {
        name: 'עסק social-bad',
        category: 'barber',
        [field]: value,
      });
      expect(res.status, field).toBe(400);
    }
  });
});
