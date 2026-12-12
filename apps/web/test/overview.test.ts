import { describe, expect, it } from 'vitest';
import { localDatePlus, setupBusiness } from './helpers';

interface Overview {
  free: { minutes: number; staff: number };
  upcomingCount: number;
  days: { date: string; count: number }[];
}

describe('owner overview', () => {
  it('reports free time left today and upcoming bookings', async () => {
    const b = await setupBusiness('overview-free');
    const read = async () =>
      (await (await b.client.get(`/api/v1/biz/${b.businessId}/overview`)).json()) as Overview;

    const first = await read();
    expect(first.free.staff).toBe(1);
    expect(first.free.minutes % 5).toBe(0);
    expect(first.free.minutes).toBeLessThanOrEqual(8 * 60);
    expect(first.upcomingCount).toBe(0);

    // A booking tomorrow counts as upcoming but does not touch today's free time.
    const date = localDatePlus(1);
    const slots = (await (
      await b.client.get(`/api/v1/biz/${b.businessId}/availability?serviceId=${b.serviceId}&date=${date}`)
    ).json()) as { slots: { startsAt: number }[] };
    const res = await b.client.post(`/api/v1/biz/${b.businessId}/bookings`, {
      serviceId: b.serviceId,
      startsAt: slots.slots[0]?.startsAt,
      name: 'לקוח בדיקה',
      phone: '052-7000001',
    });
    expect(res.status).toBe(201);
    const second = await read();
    expect(second.upcomingCount).toBe(1);
    // The day strip starts today, covers seven days and counts tomorrow's booking.
    expect(second.days).toHaveLength(7);
    expect(second.days[0]?.date).toBe(localDatePlus(0));
    expect(second.days[1]).toEqual({ date: date, count: 1 });
    expect(second.days.reduce((n, d) => n + d.count, 0)).toBe(1);
    expect(second.free.minutes).toBe(first.free.minutes);

    // Closing today removes all of it.
    const today = localDatePlus(0);
    expect(
      (
        await b.client.post(`/api/v1/biz/${b.businessId}/exceptions`, {
          kind: 'closed',
          fromDate: today,
          toDate: today,
        })
      ).status,
    ).toBe(201);
    expect((await read()).free.minutes).toBe(0);
  });
});
