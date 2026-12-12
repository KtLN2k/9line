import { formatTime } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { manageTokenFor } from './manage-link';
import type { AppEnv } from './types';
import { sendWebPush, webPushConfigured } from './webpush';

type Env = AppEnv['Bindings'];

/** How long before the booking the customer's browser reminder goes out. */
export const REMINDER_LEAD_MS = 2 * 3600_000;

interface Due {
  id: string;
  booking_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  starts_at: number;
  service_name: string;
  business_name: string;
  timezone: string;
}

/**
 * Sends the reminders customers asked for in their browser, from the cron. A booking moved to a
 * new time is reminded again for the new time; a canceled one is not. Rows are cleared a day after
 * the booking.
 */
export async function sendCustomerReminders(env: Env, now = Date.now()): Promise<number> {
  await env.DB.prepare(
    `DELETE FROM booking_push_subscriptions
      WHERE booking_id IN (SELECT id FROM bookings WHERE ends_at < ?1)`,
  )
    .bind(now - 86_400_000)
    .run();
  if (!webPushConfigured(env)) return 0;
  const { results } = await env.DB.prepare(
    `SELECT s.id, s.booking_id, s.endpoint, s.p256dh, s.auth, bk.starts_at, bk.service_name,
            biz.name AS business_name, biz.timezone
       FROM booking_push_subscriptions s
       JOIN bookings bk ON bk.id = s.booking_id
       JOIN businesses biz ON biz.id = bk.business_id
      WHERE bk.status = 'confirmed' AND bk.starts_at > ?1 AND bk.starts_at <= ?2
        AND (s.reminded_for IS NULL OR s.reminded_for != bk.starts_at)
      ORDER BY bk.starts_at LIMIT 100`,
  )
    .bind(now, now + REMINDER_LEAD_MS)
    .all<Due>();
  let sent = 0;
  const tokens = new Map<string, string | null>();
  for (const r of results) {
    if (!tokens.has(r.booking_id)) tokens.set(r.booking_id, await manageTokenFor(env, r.booking_id));
    const token = tokens.get(r.booking_id);
    const time = formatTime(r.starts_at, r.timezone);
    const result = await sendWebPush(
      env,
      { id: r.id, endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth },
      {
        title: he.myBookings.reminderTitle(r.business_name),
        body: he.myBookings.reminderBody(r.service_name, time),
        path: token ? `/m/${token}` : '/my',
        collapseId: `reminder:${r.booking_id}`,
        // A reminder that arrives after the booking has started is no use: let it expire by then.
        ttlSeconds: (r.starts_at - now) / 1000,
      },
    ).catch(() => 'error' as const);
    if (result === 'gone') {
      await env.DB.prepare('DELETE FROM booking_push_subscriptions WHERE id = ?1').bind(r.id).run();
      continue;
    }
    // A failure is not retried: a reminder that comes late is worse than none.
    await env.DB.prepare('UPDATE booking_push_subscriptions SET reminded_for = ?2 WHERE id = ?1')
      .bind(r.id, r.starts_at)
      .run();
    if (result === 'sent') sent++;
  }
  return sent;
}
