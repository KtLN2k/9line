import { describe, expect, it } from 'vitest';
import { Client, localDatePlus, setupBusiness } from './helpers';

// Smallest valid WebP (RIFF....WEBPVP8L header bytes are what the server sniffs).
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c, 0x0d, 0x00,
  0x00, 0x00, 0x2f, 0x00, 0x00, 0x00, 0x10, 0x07, 0x10, 0x11, 0x11, 0x88, 0x88, 0xfe, 0x07, 0x00,
]);

async function slots(b: Awaited<ReturnType<typeof setupBusiness>>, staffId: string, date: string) {
  const r = await b.client.get(
    `/api/v1/biz/${b.businessId}/availability?serviceId=${b.serviceId}&date=${date}&staffId=${staffId}`,
  );
  return ((await r.json()) as { slots: { startsAt: number }[] }).slots;
}

describe('staff schedule, services and time off', () => {
  it('own hours, a service list and time off all change what can be booked with that person', async () => {
    const b = await setupBusiness('staff-sched');
    const base = `/api/v1/biz/${b.businessId}/staff`;
    const { id } = (await (await b.client.post(base, { displayName: 'רוני' })).json()) as { id: string };
    const date = localDatePlus(3);

    // Default: business hours (09–17, 60-minute service → 8 starts at a 30/60 step or more).
    let detail = (await (await b.client.get(`${base}/${id}`)).json()) as {
      hours: unknown[] | null;
      serviceIds: string[];
      timeOff: unknown[];
    };
    expect(detail).toMatchObject({ hours: null, serviceIds: [], timeOff: [] });
    const all = await slots(b, id, date);
    expect(all.length).toBeGreaterThan(0);

    // Own hours: 12:00–14:00 every day → only starts that fit inside two hours.
    const hours = Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: 720, endMinute: 840 }));
    expect((await b.client.put(`${base}/${id}/hours`, { useBusinessHours: false, hours })).status).toBe(200);
    const own = await slots(b, id, date);
    expect(own.length).toBeGreaterThan(0);
    expect(own.length).toBeLessThan(all.length);
    detail = (await (await b.client.get(`${base}/${id}`)).json()) as typeof detail;
    expect(detail.hours).toHaveLength(7);

    // Back to business hours.
    expect((await b.client.put(`${base}/${id}/hours`, { useBusinessHours: true })).status).toBe(200);
    expect((await slots(b, id, date)).length).toBe(all.length);
    // Custom hours must not be empty (that would silently close the person).
    expect((await b.client.put(`${base}/${id}/hours`, { useBusinessHours: false, hours: [] })).status).toBe(
      400,
    );

    // Time off for that date: no slots with this person, other staff unaffected.
    const off = await b.client.post(`${base}/${id}/time-off`, { fromDate: date, toDate: date, note: 'חופש' });
    expect(off.status).toBe(201);
    expect(await slots(b, id, date)).toEqual([]);
    const owner = (await (await b.client.get(`/api/v1/biz/${b.businessId}`)).json()) as {
      staff: { id: string }[];
    };
    const first = owner.staff.find((s) => s.id !== id)?.id as string;
    expect((await slots(b, first, date)).length).toBeGreaterThan(0);
    const { id: offId } = (await off.json()) as { id: string };
    expect((await b.client.del(`${base}/${id}/time-off/${offId}`)).status).toBe(200);
    expect((await slots(b, id, date)).length).toBe(all.length);

    // Services: limited to another service → not offered for this one.
    const other = (await (
      await b.client.post(`/api/v1/biz/${b.businessId}/services`, {
        name: 'צבע',
        durationMinutes: 30,
        priceAgorot: 5000,
      })
    ).json()) as { id: string };
    expect((await b.client.put(`${base}/${id}/services`, { serviceIds: [other.id] })).status).toBe(200);
    expect(await slots(b, id, date)).toEqual([]);
    expect((await b.client.put(`${base}/${id}/services`, { serviceIds: [] })).status).toBe(200);
    expect((await slots(b, id, date)).length).toBe(all.length);
  });

  it('photo: stored, served with the public page, replaced and removed', async () => {
    const b = await setupBusiness('staff-photo');
    const owner = (await (await b.client.get(`/api/v1/biz/${b.businessId}`)).json()) as {
      staff: { id: string }[];
    };
    const id = owner.staff[0]?.id as string;
    const put = await b.client.req(
      'PUT',
      `/api/v1/biz/${b.businessId}/staff/${id}/photo`,
      undefined,
      {
        'content-type': 'image/webp',
      },
      undefined,
    );
    expect(put.status).toBe(400); // empty body
    const ok = await putPhoto(b.client, `/api/v1/biz/${b.businessId}/staff/${id}/photo`, WEBP);
    expect(ok.status).toBe(200);
    const pub = (await (await new Client().get(`/api/v1/public/businesses/${b.slug}`)).json()) as {
      business: { staff: { id: string; photo: string | null }[] };
    };
    const photo = pub.business.staff.find((s) => s.id === id)?.photo as string;
    expect(photo).toMatch(new RegExp(`^/api/v1/staff-photo/${id}\\?v=\\d+$`));
    const img = await new Client().get(photo);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/webp');
    // Not an image → refused, whatever the declared type.
    expect(
      (
        await putPhoto(
          b.client,
          `/api/v1/biz/${b.businessId}/staff/${id}/photo`,
          new TextEncoder().encode('<svg/>'),
        )
      ).status,
    ).toBe(400);
    expect((await b.client.del(`/api/v1/biz/${b.businessId}/staff/${id}/photo`)).status).toBe(200);
    expect((await new Client().get(photo)).status).toBe(404);
  });

  it('another business cannot read or change this staff', async () => {
    const a = await setupBusiness('staff-iso-a');
    const b = await setupBusiness('staff-iso-b');
    const owner = (await (await b.client.get(`/api/v1/biz/${b.businessId}`)).json()) as {
      staff: { id: string }[];
    };
    const id = owner.staff[0]?.id as string;
    // Through their own business id with the other tenant's staff id, and through the other id.
    for (const biz of [a.businessId, b.businessId]) {
      const base = `/api/v1/biz/${biz}/staff/${id}`;
      expect((await a.client.get(base)).status).toBe(404);
      expect((await a.client.put(`${base}/hours`, { useBusinessHours: true })).status).toBe(404);
      expect((await a.client.put(`${base}/services`, { serviceIds: [] })).status).toBe(404);
      expect(
        (await a.client.post(`${base}/time-off`, { fromDate: localDatePlus(2), toDate: localDatePlus(2) }))
          .status,
      ).toBe(404);
      expect((await putPhoto(a.client, `${base}/photo`, WEBP)).status).toBe(404);
    }
    // Services from another business cannot be assigned.
    const own = (await (await a.client.get(`/api/v1/biz/${a.businessId}`)).json()) as {
      staff: { id: string }[];
    };
    expect(
      (
        await a.client.put(`/api/v1/biz/${a.businessId}/staff/${own.staff[0]?.id}/services`, {
          serviceIds: [b.serviceId],
        })
      ).status,
    ).toBe(400);
  });
});

function putPhoto(client: Client, path: string, bytes: Uint8Array) {
  return client.req('PUT', path, undefined, { 'content-type': 'image/webp' }, bytes);
}

describe('staff role (title)', () => {
  it('is saved, shown on the public page, kept when left out and cleared with an empty value', async () => {
    const b = await setupBusiness('staff-title');
    const base = `/api/v1/biz/${b.businessId}/staff`;
    const { id } = (await (
      await b.client.post(base, { displayName: 'דנה', title: 'ספרית בכירה' })
    ).json()) as {
      id: string;
    };
    const publicStaff = async () =>
      (
        (await (await new Client().get(`/api/v1/public/businesses/${b.slug}`)).json()) as {
          business: { staff: { id: string; title?: string | null }[] };
        }
      ).business.staff.find((s) => s.id === id);
    expect((await publicStaff())?.title).toBe('ספרית בכירה');

    // A change without a title (the active switch) keeps it.
    expect((await b.client.patch(`${base}/${id}`, { displayName: 'דנה', isActive: true })).status).toBe(200);
    expect((await publicStaff())?.title).toBe('ספרית בכירה');
    const detail = (await (await b.client.get(`${base}/${id}`)).json()) as {
      staff: { title: string | null };
    };
    expect(detail.staff.title).toBe('ספרית בכירה');

    // An empty title clears it.
    expect(
      (await b.client.patch(`${base}/${id}`, { displayName: 'דנה', isActive: true, title: '' })).status,
    ).toBe(200);
    expect((await publicStaff())?.title ?? null).toBeNull();

    // Too long is refused.
    expect(
      (await b.client.patch(`${base}/${id}`, { displayName: 'דנה', isActive: true, title: 'א'.repeat(41) }))
        .status,
    ).toBe(400);
  });
});
