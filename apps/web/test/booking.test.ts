import { env } from 'cloudflare:workers';
import type { ApiErrorBody } from '@9line/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { Client, localDatePlus, setupBusiness } from './helpers';

type Days = { days: { date: string; slots: { startsAt: number; staffIds: string[] }[] }[] };

async function slotsFor(slug: string, serviceId: string, date: string) {
  const res = await new Client().get(
    `/api/v1/public/businesses/${slug}/availability?serviceId=${serviceId}&from=${date}&days=1`,
  );
  expect(res.status).toBe(200);
  return ((await res.json()) as Days).days[0]?.slots ?? [];
}

let n = 0;
function booking(serviceId: string, startsAt: number, extra: Record<string, unknown> = {}) {
  n += 1;
  return {
    serviceId,
    startsAt,
    name: 'לקוח בדיקה',
    phone: `05${String(20000000 + n).padStart(8, '0')}`,
    idempotencyKey: `key-${Date.now()}-${n}`,
    consent: true,
    ...extra,
  };
}

describe('public booking engine', () => {
  let biz: Awaited<ReturnType<typeof setupBusiness>>;
  const date = localDatePlus(3);

  beforeAll(async () => {
    biz = await setupBusiness('engine-test');
  });

  it('offers hourly starts inside opening hours (09:00–16:00 for a 60-minute service)', async () => {
    const slots = await slotsFor(biz.slug, biz.serviceId, date);
    const times = slots.map((s) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jerusalem',
        hour: '2-digit',
        minute: '2-digit',
      }).format(s.startsAt),
    );
    expect(times[0]).toBe('09:00');
    expect(times.at(-1)).toBe('16:00');
    expect(times).not.toContain('16:15');
  });

  it('books a slot, removes overlapping starts, and refuses a second booking for the same time', async () => {
    const slots = await slotsFor(biz.slug, biz.serviceId, date);
    const target = slots.find(
      (s) => new Date(s.startsAt).getUTCMinutes() === 0 && s.startsAt > (slots[4]?.startsAt ?? 0),
    );
    if (!target) throw new Error('no slot');
    const res = await new Client().post(
      `/api/v1/public/businesses/${biz.slug}/bookings`,
      booking(biz.serviceId, target.startsAt, { email: 'guest@example.test' }),
    );
    expect(res.status).toBe(201);
    const created = (await res.json()) as { booking: { code: string }; manageToken: string };
    expect(created.booking.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(created.manageToken.length).toBeGreaterThan(30);

    const after = (await slotsFor(biz.slug, biz.serviceId, date)).map((s) => s.startsAt);
    // 60-minute service: anything starting within the hour before or during the booking is gone.
    expect(after).not.toContain(target.startsAt);
    expect(after).not.toContain(target.startsAt - 30 * 60_000);
    expect(after).not.toContain(target.startsAt + 30 * 60_000);
    expect(after).toContain(target.startsAt + 60 * 60_000);

    const again = await new Client().post(
      `/api/v1/public/businesses/${biz.slug}/bookings`,
      booking(biz.serviceId, target.startsAt),
    );
    expect(again.status).toBe(409);
    expect(((await again.json()) as ApiErrorBody).error.code).toBe('SLOT_TAKEN');
  });

  it('lets exactly one of many simultaneous requests win the same time', async () => {
    const slots = await slotsFor(biz.slug, biz.serviceId, localDatePlus(4));
    const target = slots[2];
    if (!target) throw new Error('no slot');
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        new Client().post(
          `/api/v1/public/businesses/${biz.slug}/bookings`,
          booking(biz.serviceId, target.startsAt),
        ),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(7);
    const rows = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM bookings WHERE starts_at = ?1 AND status = 'confirmed'`,
    )
      .bind(target.startsAt)
      .first<{ n: number }>();
    expect(rows?.n).toBe(1);
  });

  it('lets only one of simultaneous overlapping requests (different start times) win', async () => {
    const slots = await slotsFor(biz.slug, biz.serviceId, localDatePlus(8));
    const first = slots[3];
    if (!first) throw new Error('no slot');
    // Every start inside the first booking's hour overlaps every other one.
    const overlapping = slots.filter(
      (s) => s.startsAt >= first.startsAt && s.startsAt < first.startsAt + 3_600_000,
    );
    expect(overlapping.length).toBeGreaterThan(1);
    const results = await Promise.all(
      overlapping.flatMap((s) =>
        [0, 1].map(() =>
          new Client().post(
            `/api/v1/public/businesses/${biz.slug}/bookings`,
            booking(biz.serviceId, s.startsAt),
          ),
        ),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(results.length - 1);
    const rows = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM bookings WHERE starts_at >= ?1 AND starts_at < ?2 AND status = 'confirmed'`,
    )
      .bind(first.startsAt, first.startsAt + 3_600_000)
      .first<{ n: number }>();
    expect(rows?.n).toBe(1);
  });

  it('is idempotent for retried submissions', async () => {
    const slots = await slotsFor(biz.slug, biz.serviceId, localDatePlus(5));
    const body = booking(biz.serviceId, (slots[0] as { startsAt: number }).startsAt);
    const c = new Client();
    const a = (await (await c.post(`/api/v1/public/businesses/${biz.slug}/bookings`, body)).json()) as {
      booking: { id: string };
    };
    const b = await c.post(`/api/v1/public/businesses/${biz.slug}/bookings`, body);
    expect(b.status).toBe(200);
    expect(((await b.json()) as { booking: { id: string } }).booking.id).toBe(a.booking.id);
  });

  it('refuses times in the past, outside hours, or not on the grid', async () => {
    const c = new Client();
    const past = await c.post(
      `/api/v1/public/businesses/${biz.slug}/bookings`,
      booking(biz.serviceId, Date.now() - 3_600_000),
    );
    expect(past.status).toBe(409);
    const slots = await slotsFor(biz.slug, biz.serviceId, localDatePlus(6));
    const first = (slots[0] as { startsAt: number }).startsAt;
    expect(
      (
        await c.post(
          `/api/v1/public/businesses/${biz.slug}/bookings`,
          booking(biz.serviceId, first - 3_600_000),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await c.post(
          `/api/v1/public/businesses/${biz.slug}/bookings`,
          booking(biz.serviceId, first + 7 * 60_000),
        )
      ).status,
    ).toBe(409);
  });

  it('validates contact details without echoing them', async () => {
    const res = await new Client().post(
      `/api/v1/public/businesses/${biz.slug}/bookings`,
      booking(biz.serviceId, Date.now(), { phone: '12345' }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.fields?.phone).toBe('phone');
    expect(JSON.stringify(body)).not.toContain('12345');
  });

  it('never accepts bookings for the demo business', async () => {
    const res = await new Client().get(
      '/api/v1/public/businesses/demo-barber/availability?serviceId=demo-svc-1&from=2030-01-01',
    );
    expect(res.status).toBe(422);
  });

  it('manage link: details, ICS, reschedule, cancel — and the slot frees up', async () => {
    const day = localDatePlus(7);
    const slots = await slotsFor(biz.slug, biz.serviceId, day);
    const first = (slots[1] as { startsAt: number }).startsAt;
    const created = (await (
      await new Client().post(`/api/v1/public/businesses/${biz.slug}/bookings`, booking(biz.serviceId, first))
    ).json()) as {
      manageToken: string;
    };
    const c = new Client();
    const base = `/api/v1/public/manage/${created.manageToken}`;
    const details = (await (await c.get(base)).json()) as {
      booking: { startsAt: number; canChange: boolean };
    };
    expect(details.booking).toMatchObject({ startsAt: first, canChange: true });

    const ics = await c.get(`${base}/ics`);
    expect(ics.headers.get('content-type')).toContain('text/calendar');
    // Inline, so Safari on iPhone and Mac opens it in Calendar ("Add to Calendar") instead of saving it.
    expect(ics.headers.get('content-disposition')).toMatch(/^inline; filename="9line-.+\.ics"$/);
    const text = await ics.text();
    expect(text).toContain('BEGIN:VEVENT');
    expect(text).toMatch(/DTSTART:\d{8}T\d{6}Z/);

    const target = first + 3 * 3_600_000;
    expect((await c.post(`${base}/reschedule`, { startsAt: target })).status).toBe(200);
    let free = (await slotsFor(biz.slug, biz.serviceId, day)).map((s) => s.startsAt);
    expect(free).toContain(first);
    expect(free).not.toContain(target);

    expect((await c.post(`${base}/cancel`)).status).toBe(200);
    free = (await slotsFor(biz.slug, biz.serviceId, day)).map((s) => s.startsAt);
    expect(free).toContain(target);
    expect((await c.post(`${base}/cancel`)).status).toBe(422);
    expect((await c.get('/api/v1/public/manage/not-a-real-token-but-long-enough')).status).toBe(404);
  });

  it('records the booking in the owner calendar, customers and notifications', async () => {
    const from = Date.now();
    const cal = (await (
      await biz.client.get(`/api/v1/biz/${biz.businessId}/calendar?from=${from}&to=${from + 30 * 86_400_000}`)
    ).json()) as {
      bookings: { customerName: string; status: string }[];
    };
    expect(cal.bookings.length).toBeGreaterThan(0);
    expect(cal.bookings[0]?.customerName).toBe('לקוח בדיקה');
    const customers = (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/customers`)).json()) as {
      customers: unknown[];
    };
    expect(customers.customers.length).toBeGreaterThan(0);
    const inbox = (await (await biz.client.get(`/api/v1/biz/${biz.businessId}/notifications`)).json()) as {
      unread: number;
    };
    expect(inbox.unread).toBeGreaterThan(0);
    const outbox = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM notification_outbox WHERE status = 'sent'`,
    ).first<{ n: number }>();
    expect(outbox?.n).toBe(0); // no provider in tests → nothing claims to be sent
  });

  it('owner blocks time and manual bookings respect conflicts', async () => {
    const day = localDatePlus(8);
    const slots = await slotsFor(biz.slug, biz.serviceId, day);
    const s0 = (slots[0] as { startsAt: number }).startsAt;
    const block = await biz.client.post(`/api/v1/biz/${biz.businessId}/blocks`, {
      startsAt: s0,
      endsAt: s0 + 2 * 3_600_000,
      reason: 'פגישה',
    });
    expect(block.status).toBe(201);
    const after = (await slotsFor(biz.slug, biz.serviceId, day)).map((s) => s.startsAt);
    expect(after).not.toContain(s0);
    expect(after).not.toContain(s0 + 3_600_000);
    const manual = await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings`, {
      serviceId: biz.serviceId,
      startsAt: s0,
      name: 'לקוח טלפוני',
      phone: '052-7654320',
      allowOutsideHours: true,
    });
    expect(manual.status).toBe(409);
    const ok = await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings`, {
      serviceId: biz.serviceId,
      startsAt: s0 + 2 * 3_600_000,
      name: 'לקוח טלפוני',
      phone: '052-7654321',
    });
    expect(ok.status).toBe(201);
  });
});

describe('tenant isolation', () => {
  it('an owner cannot read or change another business', async () => {
    const a = await setupBusiness('tenant-a');
    const b = await setupBusiness('tenant-b');
    const paths = [
      `/api/v1/biz/${b.businessId}`,
      `/api/v1/biz/${b.businessId}/services`,
      `/api/v1/biz/${b.businessId}/customers`,
      `/api/v1/biz/${b.businessId}/bookings`,
      `/api/v1/biz/${b.businessId}/overview`,
    ];
    for (const p of paths) expect((await a.client.get(p)).status, p).toBe(404);
    expect(
      (
        await a.client.patch(`/api/v1/biz/${b.businessId}/services/${b.serviceId}`, {
          name: 'x',
          durationMinutes: 30,
          priceAgorot: 1,
        })
      ).status,
    ).toBe(404);
    // Using their own business id with the other tenant's service id must not touch it either.
    expect(
      (
        await a.client.patch(`/api/v1/biz/${a.businessId}/services/${b.serviceId}`, {
          name: 'x',
          durationMinutes: 30,
          priceAgorot: 1,
        })
      ).status,
    ).toBe(404);
    expect((await a.client.del(`/api/v1/biz/${a.businessId}/services/${b.serviceId}`)).status).toBe(404);
    const svc = await env.DB.prepare('SELECT name, archived_at FROM services WHERE id = ?1')
      .bind(b.serviceId)
      .first<{ name: string; archived_at: number | null }>();
    expect(svc).toMatchObject({ name: 'תספורת', archived_at: null });
  });

  it('a customer of one business is invisible to another', async () => {
    const a = await setupBusiness('iso-a');
    const b = await setupBusiness('iso-b');
    const slots = await slotsFor(b.slug, b.serviceId, localDatePlus(3));
    await new Client().post(
      `/api/v1/public/businesses/${b.slug}/bookings`,
      booking(b.serviceId, (slots[0] as { startsAt: number }).startsAt),
    );
    const bCustomers = (await (await b.client.get(`/api/v1/biz/${b.businessId}/customers`)).json()) as {
      customers: { id: string }[];
    };
    const customerId = bCustomers.customers[0]?.id;
    expect(customerId).toBeDefined();
    expect((await a.client.get(`/api/v1/biz/${a.businessId}/customers/${customerId}`)).status).toBe(404);
    expect(
      (await a.client.patch(`/api/v1/biz/${a.businessId}/customers/${customerId}/notes`, { notes: 'x' }))
        .status,
    ).toBe(404);
    const aCustomers = (await (await a.client.get(`/api/v1/biz/${a.businessId}/customers`)).json()) as {
      customers: unknown[];
    };
    expect(aCustomers.customers).toHaveLength(0);
  });
});

describe('draft preview', () => {
  it('only members can preview an unpublished page; it cannot be booked', async () => {
    const { client, businessId, slug } = await setupBusiness('preview-biz');
    expect((await client.post(`/api/v1/biz/${businessId}/unpublish`)).status).toBe(200);
    // Anonymous visitors cannot tell a draft exists.
    expect((await new Client().get(`/api/v1/public/businesses/${slug}`)).status).toBe(404);
    // Another signed-in user cannot either.
    const other = new Client();
    await other.post('/api/v1/auth/register', {
      name: 'אחר',
      email: `other-${Date.now()}@example.com`,
      password: 'correct-horse-battery',
    });
    expect((await other.get(`/api/v1/public/businesses/${slug}`)).status).toBe(404);
    // The owner sees a preview with booking closed, and it is never publicly cached.
    const res = await client.get(`/api/v1/public/businesses/${slug}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const { business } = (await res.json()) as { business: { isPreview: boolean; bookingEnabled: boolean } };
    expect(business.isPreview).toBe(true);
    expect(business.bookingEnabled).toBe(false);
  });
});

describe('reschedule safety', () => {
  let biz: Awaited<ReturnType<typeof setupBusiness>>;
  beforeAll(async () => {
    biz = await setupBusiness('reschedule-safety');
  });

  async function book(day: string, index: number) {
    const slots = await slotsFor(biz.slug, biz.serviceId, day);
    const startsAt = (slots[index] as { startsAt: number }).startsAt;
    const res = await new Client().post(
      `/api/v1/public/businesses/${biz.slug}/bookings`,
      booking(biz.serviceId, startsAt),
    );
    expect(res.status).toBe(201);
    const { booking: created } = (await res.json()) as { booking: { id: string } };
    return { bookingId: created.id, startsAt };
  }

  it('a reschedule that lost the race to a cancel changes nothing and holds no slot', async () => {
    const { bookingId, startsAt } = await book(localDatePlus(4), 0);
    const { BOOKING_ROW_COLUMNS, rescheduleBooking } = await import('../worker/lib/bookings');
    // The reschedule request read the booking while it was still confirmed…
    const stale = await env.DB.prepare(`SELECT ${BOOKING_ROW_COLUMNS} FROM bookings WHERE id = ?1`)
      .bind(bookingId)
      .first();
    // …then a cancel committed first.
    const cancel = await biz.client.post(`/api/v1/biz/${biz.businessId}/bookings/${bookingId}/status`, {
      status: 'canceled',
    });
    expect(cancel.status).toBe(200);
    const target = startsAt + 3 * 3_600_000;
    await expect(
      // biome-ignore lint/suspicious/noExplicitAny: row shape is BookingRow
      rescheduleBooking(env.DB, stale as any, target, (stale as any).staff_id, {
        type: 'user',
        userId: null,
      }),
    ).rejects.toMatchObject({ code: 'BUSINESS_RULE' });
    const row = await env.DB.prepare('SELECT status, starts_at AS startsAt FROM bookings WHERE id = ?1')
      .bind(bookingId)
      .first();
    expect(row).toMatchObject({ status: 'canceled', startsAt });
    const held = await env.DB.prepare('SELECT COUNT(*) AS n FROM booking_reservations WHERE booking_id = ?1')
      .bind(bookingId)
      .first<{ n: number }>();
    expect(held?.n).toBe(0);
    const stray = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM booking_reservations WHERE resource_id = '__stale__'",
    ).first<{ n: number }>();
    expect(stray?.n).toBe(0);
  });

  it('owner reschedule availability uses the booked duration, not the edited service', async () => {
    const day = localDatePlus(5);
    const { bookingId } = await book(day, 0);
    // The service is shortened from 60 to 30 minutes after the booking was made.
    const patch = await biz.client.patch(`/api/v1/biz/${biz.businessId}/services/${biz.serviceId}`, {
      name: 'תספורת',
      durationMinutes: 30,
      priceAgorot: 8000,
    });
    expect(patch.status).toBe(200);
    const res = await biz.client.get(
      `/api/v1/biz/${biz.businessId}/availability?serviceId=${biz.serviceId}&date=${day}&excludeBookingId=${bookingId}`,
    );
    expect(res.status).toBe(200);
    const { slots } = (await res.json()) as { slots: { startsAt: number }[] };
    const last = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jerusalem',
      hour: '2-digit',
      minute: '2-digit',
    }).format((slots.at(-1) as { startsAt: number }).startsAt);
    expect(last).toBe('16:00'); // 60-minute snapshot must end by 17:00
    const other = await setupBusiness('reschedule-safety-other');
    const foreign = await other.client.get(
      `/api/v1/biz/${other.businessId}/availability?serviceId=${other.serviceId}&date=${day}&excludeBookingId=${bookingId}`,
    );
    expect(foreign.status).toBe(404);
  });
});

describe('service photos', () => {
  it('uses only the business’s own live photos and shows them on the public page', async () => {
    const a = await setupBusiness('photos-a');
    const b = await setupBusiness('photos-b');
    const insert = (id: string, businessId: string) =>
      env.DB.prepare(
        `INSERT INTO media (id, business_id, kind, r2_key, mime_type, byte_size, alt_he, created_at)
         VALUES (?1, ?2, 'gallery', ?3, 'image/webp', 10, 'תמונה', ?4)`,
      )
        .bind(id, businessId, `d1:${id}`, Date.now())
        .run();
    await insert('media-own-a', a.businessId);
    await insert('media-of-b', b.businessId);
    const svc = (imageMediaId: string | null | undefined) =>
      a.client.patch(`/api/v1/biz/${a.businessId}/services/${a.serviceId}`, {
        name: 'תספורת',
        durationMinutes: 60,
        priceAgorot: 8000,
        ...(imageMediaId === undefined ? {} : { imageMediaId }),
      });
    expect((await svc('media-of-b')).status).toBe(400);
    expect((await svc('media-own-a')).status).toBe(200);
    // Omitting the field keeps the photo (e.g. pausing a service).
    expect((await svc(undefined)).status).toBe(200);
    const page = async () =>
      (
        (await (await new Client().get(`/api/v1/public/businesses/${a.slug}`)).json()) as {
          business: { services: { image: { id: string } | null }[] };
        }
      ).business.services[0]?.image;
    expect(await page()).toMatchObject({ id: 'media-own-a' });
    // A deleted photo disappears from the service.
    await env.DB.prepare('UPDATE media SET deleted_at = ?2 WHERE id = ?1')
      .bind('media-own-a', Date.now())
      .run();
    expect(await page()).toBeNull();
    expect((await svc(null)).status).toBe(200);
  });
});

describe('customer changes follow the business cancellation window', () => {
  it('allows changes before the window and refuses them inside it, server-side', async () => {
    const b = await setupBusiness('cancel-window');
    // 48 hours' notice for changes.
    await env.DB.prepare('UPDATE businesses SET cancel_window_minutes = 2880 WHERE id = ?1')
      .bind(b.businessId)
      .run();
    const book = async (day: number, i: number) => {
      const slots = await slotsFor(b.slug, b.serviceId, localDatePlus(day));
      const s = slots[i];
      if (!s) throw new Error('no slot');
      const res = await new Client().post(
        `/api/v1/public/businesses/${b.slug}/bookings`,
        booking(b.serviceId, s.startsAt),
      );
      expect(res.status).toBe(201);
      return ((await res.json()) as { manageToken: string }).manageToken;
    };
    const c = new Client();
    // Tomorrow: inside the 48-hour window.
    const soon = await book(1, 2);
    const details = (await (await c.get(`/api/v1/public/manage/${soon}`)).json()) as {
      booking: { canChange: boolean };
    };
    expect(details.booking.canChange).toBe(false);
    const cancel = await c.post(`/api/v1/public/manage/${soon}/cancel`, {});
    expect(cancel.status).toBe(422);
    expect(((await cancel.json()) as ApiErrorBody).error.code).toBe('BUSINESS_RULE');
    const later = (await slotsFor(b.slug, b.serviceId, localDatePlus(6)))[3] as { startsAt: number };
    expect(
      (await c.post(`/api/v1/public/manage/${soon}/reschedule`, { startsAt: later.startsAt })).status,
    ).toBe(422);

    // A week ahead: outside the window, so the customer can cancel.
    const far = await book(7, 2);
    expect(
      ((await (await c.get(`/api/v1/public/manage/${far}`)).json()) as { booking: { canChange: boolean } })
        .booking.canChange,
    ).toBe(true);
    expect((await c.post(`/api/v1/public/manage/${far}/cancel`, {})).status).toBe(200);
  });
});

describe('limits on one person filling a calendar', () => {
  it('caps the upcoming times one phone number holds at a business', async () => {
    const b = await setupBusiness('open-cap');
    const phone = '0529990001';
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      const s = (await slotsFor(b.slug, b.serviceId, localDatePlus(2 + i)))[1];
      if (!s) throw new Error('no slot');
      const res = await new Client().post(
        `/api/v1/public/businesses/${b.slug}/bookings`,
        booking(b.serviceId, s.startsAt, { phone }),
      );
      statuses.push(res.status);
      if (res.status !== 201) expect(((await res.json()) as ApiErrorBody).error.code).toBe('BUSINESS_RULE');
    }
    expect(statuses).toEqual([201, 201, 201, 201, 422]);
  });

  it('caps new bookings from one network at one business per day', async () => {
    const b = await setupBusiness('ip-cap');
    const c = new Client();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const slots = await slotsFor(b.slug, b.serviceId, localDatePlus(2 + (i % 5)));
      const s = slots[Math.floor(i / 5)];
      if (!s) throw new Error('no slot');
      const url = `/api/v1/public/businesses/${b.slug}/bookings`;
      const res = await c.post(url, booking(b.serviceId, s.startsAt));
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});

it('reserves a named worker, then uses another free worker for the same time without a preference', async () => {
  const b = await setupBusiness('team-choice');
  const base = `/api/v1/biz/${b.businessId}/staff`;
  const { id } = (await (await b.client.post(base, { displayName: 'רוני' })).json()) as { id: string };
  await b.client.put(`${base}/${id}/services`, { serviceIds: [b.serviceId] });
  const url = `/api/v1/public/businesses/${b.slug}`;
  const { business } = (await (await new Client().get(url)).json()) as {
    business: { staff: { id: string; serviceIds?: string[] }[] };
  };
  expect(business.staff.find((s) => s.id === id)?.serviceIds).toEqual([b.serviceId]);
  const date = localDatePlus(4);
  const first = (await slotsFor(b.slug, b.serviceId, date))[0];
  if (!first) throw new Error('no slot');
  expect(first.staffIds).toHaveLength(2);
  const reserve = (staffId: string | null) =>
    new Client().post(`${url}/bookings`, booking(b.serviceId, first.startsAt, { staffId }));
  expect((await reserve(id)).status).toBe(201);
  const remaining = (await slotsFor(b.slug, b.serviceId, date)).find((s) => s.startsAt === first.startsAt);
  expect(remaining?.staffIds).toEqual(first.staffIds.filter((s) => s !== id));
  expect((await reserve(id)).status).toBe(409);
  expect((await reserve(null)).status).toBe(201);
  expect((await reserve(null)).status).toBe(409);
});
