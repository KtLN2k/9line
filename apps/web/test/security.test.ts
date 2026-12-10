import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { Client, call, localDatePlus, setupBusiness } from './helpers';

type Days = { days: { date: string; slots: { startsAt: number; staffIds: string[] }[] }[] };

/** One business with a booking, a customer, a block, a day off and a photo of its own. */
async function tenantWithData(slug: string) {
  const t = await setupBusiness(slug);
  const date = localDatePlus(4);
  const res = await new Client().get(
    `/api/v1/public/businesses/${slug}/availability?serviceId=${t.serviceId}&from=${date}&days=1`,
  );
  const slots = ((await res.json()) as Days).days[0]?.slots ?? [];
  const slot = slots[2];
  if (!slot) throw new Error('no slot');
  const booked = await new Client().post(`/api/v1/public/businesses/${slug}/bookings`, {
    serviceId: t.serviceId,
    startsAt: slot.startsAt,
    name: 'לקוחה פרטית',
    phone: `05${String(Date.now() % 100_000_000).padStart(8, '0')}`,
    idempotencyKey: `sec-${slug}-${Date.now()}`,
    consent: true,
  });
  expect(booked.status, await booked.clone().text()).toBe(201);
  const bk = (await env.DB.prepare(
    'SELECT id, customer_id, staff_id, starts_at, status FROM bookings WHERE business_id = ?1',
  )
    .bind(t.businessId)
    .first()) as { id: string; customer_id: string; staff_id: string; starts_at: number; status: string };
  const blockStart = slot.startsAt + 3 * 3_600_000;
  const block = await t.client.post(`/api/v1/biz/${t.businessId}/blocks`, {
    startsAt: blockStart,
    endsAt: blockStart + 1_800_000,
  });
  expect(block.status, await block.clone().text()).toBeLessThan(300);
  const exception = await t.client.post(`/api/v1/biz/${t.businessId}/exceptions`, {
    kind: 'closed',
    fromDate: localDatePlus(20),
    toDate: localDatePlus(21),
  });
  expect(exception.status, await exception.clone().text()).toBeLessThan(300);
  const mediaId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO media (id, business_id, kind, r2_key, mime_type, byte_size, width, height, alt_he, sort_order, created_at, shown)
       VALUES (?1, ?2, 'gallery', ?3, 'image/webp', 4, 400, 400, 'תמונה', 1, ?4, 1)`,
    ).bind(mediaId, t.businessId, `d1:${mediaId}`, Date.now()),
    env.DB.prepare('INSERT INTO media_blobs (media_id, business_id, bytes) VALUES (?1, ?2, ?3)').bind(
      mediaId,
      t.businessId,
      new Uint8Array([1, 2, 3, 4]),
    ),
  ]);
  const ids = {
    blockId: (
      (await env.DB.prepare('SELECT id FROM calendar_blocks WHERE business_id = ?1')
        .bind(t.businessId)
        .first()) as { id: string }
    ).id,
    exceptionId: (
      (await env.DB.prepare('SELECT id FROM availability_exceptions WHERE business_id = ?1')
        .bind(t.businessId)
        .first()) as { id: string }
    ).id,
  };
  return {
    ...t,
    booking: bk,
    mediaId,
    ...ids, // Clear of the booking (one hour) and the block (three hours after it).
    freeSlot: slot.startsAt + 90 * 60_000,
  };
}

/** Everything that belongs to the tenant, as stored. */
async function snapshot(businessId: string) {
  const q = (sql: string) =>
    env.DB.prepare(sql)
      .bind(businessId)
      .all()
      .then((r) => r.results);
  return {
    bookings: await q(
      'SELECT id, status, starts_at, staff_id, updated_at FROM bookings WHERE business_id = ?1',
    ),
    customers: await q('SELECT id, name, notes FROM customers WHERE business_id = ?1'),
    staff: await q('SELECT id, display_name, is_active FROM staff WHERE business_id = ?1'),
    services: await q('SELECT id, name, sort_order, archived_at FROM services WHERE business_id = ?1'),
    blocks: await q('SELECT id FROM calendar_blocks WHERE business_id = ?1'),
    exceptions: await q('SELECT id FROM availability_exceptions WHERE business_id = ?1'),
    media: await q('SELECT id, deleted_at FROM media WHERE business_id = ?1'),
  };
}

describe('tenant isolation', () => {
  it("an owner cannot reach another business's records through their own business's routes", async () => {
    const a = await tenantWithData('sec-tenant-a');
    const b = await tenantWithData('sec-tenant-b');
    const before = await snapshot(b.businessId);
    const own = `/api/v1/biz/${a.businessId}`;
    const theirs = `/api/v1/biz/${b.businessId}`;

    const attempts: [string, () => Promise<Response>][] = [
      // Their business id: not a member.
      ['their booking', () => a.client.get(`${theirs}/bookings/${b.booking.id}`)],
      ['their calendar', () => a.client.get(`${theirs}/calendar?from=${localDatePlus(0)}&days=7`)],
      ['their customer', () => a.client.get(`${theirs}/customers/${b.booking.customer_id}`)],
      ['their notifications', () => a.client.get(`${theirs}/notifications`)],
      ['their integrations', () => a.client.get(`${theirs}/integrations`)],
      ['their page design', () => a.client.get(`${theirs}/page-design`)],
      [
        'their cancel',
        () => a.client.post(`${theirs}/bookings/${b.booking.id}/status`, { status: 'canceled' }),
      ],
      ['their feed', () => a.client.post(`${theirs}/integrations/feed`, {})],
      ['their unpublish', () => a.client.post(`${theirs}/unpublish`, {})],
      // Own business id, their record ids.
      ['booking', () => a.client.get(`${own}/bookings/${b.booking.id}`)],
      [
        'reschedule',
        () => a.client.post(`${own}/bookings/${b.booking.id}/reschedule`, { startsAt: b.freeSlot }),
      ],
      ['cancel', () => a.client.post(`${own}/bookings/${b.booking.id}/status`, { status: 'canceled' })],
      ['customer', () => a.client.get(`${own}/customers/${b.booking.customer_id}`)],
      ['notes', () => a.client.patch(`${own}/customers/${b.booking.customer_id}/notes`, { notes: 'x' })],
      [
        'staff',
        () => a.client.patch(`${own}/staff/${b.booking.staff_id}`, { displayName: 'x', isActive: false }),
      ],
      ['block', () => a.client.del(`${own}/blocks/${b.blockId}`)],
      ['day off', () => a.client.del(`${own}/exceptions/${b.exceptionId}`)],
      ['photo', () => a.client.del(`${own}/media/${b.mediaId}`)],
      // Their ids inside own writes.
      [
        'block on their staff',
        () =>
          a.client.post(`${own}/blocks`, {
            staffId: b.booking.staff_id,
            startsAt: b.freeSlot,
            endsAt: b.freeSlot + 1_800_000,
          }),
      ],
      [
        'booking with their service',
        () =>
          a.client.post(`${own}/bookings`, { serviceId: b.serviceId, startsAt: a.freeSlot, name: 'לקוח' }),
      ],
      [
        'booking for their customer',
        () =>
          a.client.post(`${own}/bookings`, {
            serviceId: a.serviceId,
            startsAt: a.freeSlot,
            customerId: b.booking.customer_id,
          }),
      ],
      [
        'own booking onto their staff',
        () =>
          a.client.post(`${own}/bookings/${a.booking.id}/reschedule`, {
            startsAt: a.freeSlot,
            staffId: b.booking.staff_id,
          }),
      ],
      [
        'their photo in own page',
        () => a.client.put(`${own}/page-design/draft`, { theme: {}, gallery: [b.mediaId] }),
      ],
    ];
    for (const [name, attempt] of attempts) {
      const res = await attempt();
      expect([400, 403, 404, 422], name).toContain(res.status);
      // No error leaks the other tenant's data.
      const text = await res.text();
      expect(text, name).not.toContain('לקוחה פרטית');
      expect(text, name).not.toContain(b.booking.customer_id);
    }
    // The same routes work on the owner's own records, so the refusals above are about ownership.
    const ownBooking = await a.client.post(`${own}/bookings`, {
      serviceId: a.serviceId,
      startsAt: a.freeSlot,
      customerId: a.booking.customer_id,
    });
    expect(ownBooking.status, await ownBooking.clone().text()).toBe(201);
    expect((await a.client.get(`${own}/customers/${a.booking.customer_id}`)).status).toBe(200);
    expect((await a.client.del(`${own}/blocks/${a.blockId}`)).status).toBe(200);
    // Reordering with their service ids changes nothing of theirs.
    await a.client.post(`${own}/services/reorder`, { ids: [b.serviceId] });

    expect(await snapshot(b.businessId)).toEqual(before);
  });

  it('a signed-out visitor reaches no owner route', async () => {
    const t = await tenantWithData('sec-anon');
    const anon = new Client();
    for (const path of [
      '',
      '/bookings',
      `/bookings/${t.booking.id}`,
      '/customers',
      '/integrations',
      '/page-design',
    ])
      expect((await anon.get(`/api/v1/biz/${t.businessId}${path}`)).status, path).toBe(401);
    expect(
      (await anon.post(`/api/v1/biz/${t.businessId}/bookings/${t.booking.id}/status`, { status: 'canceled' }))
        .status,
    ).toBe(401);
  });
});

describe('uploads', () => {
  async function send(
    t: Awaited<ReturnType<typeof setupBusiness>>,
    bytes: Uint8Array,
    qs: Record<string, string>,
  ) {
    return call(
      `/api/v1/biz/${t.businessId}/media?${new URLSearchParams({ alt: 'תמונה', kind: 'gallery', ...qs })}`,
      {
        method: 'POST',
        headers: {
          origin: 'http://localhost',
          'cf-connecting-ip': t.client.ip,
          'content-type': 'image/webp',
          cookie: [...t.client.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        },
        body: bytes,
      },
    );
  }
  const enc = (s: string) => new TextEncoder().encode(s);
  const WEBP = new Uint8Array([...enc('RIFF'), 24, 0, 0, 0, ...enc('WEBPVP8 '), ...new Array(16).fill(0)]);

  it('keeps only real images, served inert, with sane size hints', async () => {
    const t = await setupBusiness('sec-uploads');
    // Script-capable or unknown content is refused whatever the declared type says.
    for (const bad of [
      enc('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      enc('<!doctype html><script>alert(1)</script>'),
      enc('GIF89a....'),
      new Uint8Array(0),
    ])
      expect((await send(t, bad, {})).status).toBe(400);
    // Too large, even when the declared length lies.
    const big = new Uint8Array(700 * 1024);
    big.set(WEBP);
    expect((await send(t, big, {})).status).toBe(400);

    const ok = await send(t, WEBP, { w: '-5', h: '1e308' });
    expect(ok.status).toBe(201);
    const { id } = (await ok.json()) as { id: string };
    const row = await env.DB.prepare('SELECT width, height, mime_type FROM media WHERE id = ?1')
      .bind(id)
      .first();
    expect(row).toEqual({ width: null, height: null, mime_type: 'image/webp' });

    const served = await call(`/api/v1/media/${id}`);
    expect(served.headers.get('content-type')).toBe('image/webp');
    expect(served.headers.get('x-content-type-options')).toBe('nosniff');
    expect(served.headers.get('content-security-policy')).toBe("default-src 'none'");
  });
});
