import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { inboxAlertStmt, queueUpcomingAlerts } from '../worker/lib/inbox';
import { localDatePlus, setupBusiness } from './helpers';

interface Item {
  id: string;
  type: string;
  bookingId: string | null;
  readAt: number | null;
  startsAt: number | null;
}
type Inbox = { notifications: Item[]; unread: number };

async function bookTomorrow(b: Awaited<ReturnType<typeof setupBusiness>>, phone: string, index = 0) {
  const date = localDatePlus(1);
  const slots = (await (
    await b.client.get(`/api/v1/biz/${b.businessId}/availability?serviceId=${b.serviceId}&date=${date}`)
  ).json()) as { slots: { startsAt: number }[] };
  const startsAt = slots.slots[index]?.startsAt ?? 0;
  const res = await b.client.post(`/api/v1/biz/${b.businessId}/bookings`, {
    serviceId: b.serviceId,
    startsAt,
    name: 'לקוח בדיקה',
    phone,
  });
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  return { id, startsAt };
}

describe('notifications center', () => {
  it('announces a booking starting soon once, again after a move, never once canceled', async () => {
    const b = await setupBusiness('inbox-upcoming');
    const inbox = async () =>
      (await (await b.client.get(`/api/v1/biz/${b.businessId}/notifications`)).json()) as Inbox;
    const first = await bookTomorrow(b, '052-7100001');
    const second = await bookTomorrow(b, '052-7100002', 4);

    // 40 minutes before the first booking: only that one is inside the hour.
    const at = first.startsAt - 40 * 60_000;
    expect(await queueUpcomingAlerts(env.DB, at)).toBe(1);
    expect(await queueUpcomingAlerts(env.DB, at + 15 * 60_000)).toBe(0); // the next cron run
    let upcoming = (await inbox()).notifications.filter((n) => n.type === 'booking_upcoming');
    expect(upcoming).toEqual([expect.objectContaining({ bookingId: first.id, startsAt: first.startsAt })]);

    // Moved to a later time: announced again for the new time.
    const moved = second.startsAt + 3 * 3_600_000;
    expect(
      (
        await b.client.post(`/api/v1/biz/${b.businessId}/bookings/${first.id}/reschedule`, {
          startsAt: moved,
        })
      ).status,
    ).toBe(200);
    expect(await queueUpcomingAlerts(env.DB, moved - 30 * 60_000)).toBe(1);

    // Canceled: nothing to announce.
    expect(
      (
        await b.client.post(`/api/v1/biz/${b.businessId}/bookings/${second.id}/status`, {
          status: 'canceled',
        })
      ).status,
    ).toBe(200);
    expect(await queueUpcomingAlerts(env.DB, second.startsAt - 30 * 60_000)).toBe(0);
    upcoming = (await inbox()).notifications.filter((n) => n.type === 'booking_upcoming');
    expect(upcoming.map((n) => n.startsAt).sort()).toEqual([first.startsAt, moved].sort());
  });

  it('keeps one unread alert per problem, marks one or all read, and stays inside the business', async () => {
    const b = await setupBusiness('inbox-alerts');
    const other = await setupBusiness('inbox-alerts-other');
    const inbox = async () =>
      (await (await b.client.get(`/api/v1/biz/${b.businessId}/notifications`)).json()) as Inbox;
    const now = Date.now();
    for (let i = 0; i < 3; i++)
      await inboxAlertStmt(env.DB, b.businessId, 'calendar_sync_failed', now + i).run();
    await inboxAlertStmt(env.DB, b.businessId, 'calendar_reconnect', now).run();
    await bookTomorrow(b, '052-7100003');
    let box = await inbox();
    expect(box.notifications.filter((n) => n.type === 'calendar_sync_failed')).toHaveLength(1);
    expect(box.unread).toBe(3);

    // Another owner can neither read nor mark this business's notifications.
    const target = box.notifications.find((n) => n.type === 'calendar_sync_failed');
    expect(
      (await other.client.post(`/api/v1/biz/${b.businessId}/notifications/${target?.id}/read`)).status,
    ).toBe(404);
    expect(
      (await other.client.post(`/api/v1/biz/${other.businessId}/notifications/${target?.id}/read`)).status,
    ).toBe(200);
    expect((await inbox()).unread).toBe(3);

    expect((await b.client.post(`/api/v1/biz/${b.businessId}/notifications/${target?.id}/read`)).status).toBe(
      200,
    );
    box = await inbox();
    expect(box.unread).toBe(2);
    // Once read, the same problem can be reported again.
    await inboxAlertStmt(env.DB, b.businessId, 'calendar_sync_failed', now + 10).run();
    expect((await inbox()).unread).toBe(3);

    expect((await b.client.post(`/api/v1/biz/${b.businessId}/notifications/read`)).status).toBe(200);
    box = await inbox();
    expect(box.unread).toBe(0);
    expect(box.notifications.every((n) => n.readAt)).toBe(true);
  });
});
