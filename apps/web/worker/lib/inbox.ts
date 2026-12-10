import { he } from '@9line/shared/i18n';
import { newId } from './crypto';

/** In-app alerts about the business itself (not one booking). */
export type InboxAlert = 'calendar_reconnect' | 'calendar_sync_failed';

const ALERT_TITLE: Record<InboxAlert, string> = {
  calendar_reconnect: he.notifications.calendarReconnect,
  calendar_sync_failed: he.notifications.calendarSyncFailed,
};

/**
 * Adds an alert unless the same one is already waiting unread, so a failing calendar that is
 * retried every few minutes shows up once, not once per attempt.
 */
export function inboxAlertStmt(db: D1Database, businessId: string, type: InboxAlert, now: number) {
  return db
    .prepare(
      `INSERT INTO notifications (id, business_id, user_id, type, title, body, booking_id, created_at)
       SELECT ?1, ?2, NULL, ?3, ?4, NULL, NULL, ?5
        WHERE NOT EXISTS (SELECT 1 FROM notifications WHERE business_id = ?2 AND type = ?3 AND read_at IS NULL)`,
    )
    .bind(newId(), businessId, type, ALERT_TITLE[type], now);
}

/** The owner reconnected or resynced: the calendar alerts are no longer news. */
export function resolveCalendarAlertsStmt(db: D1Database, businessId: string, now: number) {
  return db
    .prepare(
      `UPDATE notifications SET read_at = ?2
        WHERE business_id = ?1 AND read_at IS NULL AND type IN ('calendar_reconnect', 'calendar_sync_failed')`,
    )
    .bind(businessId, now);
}

/** How long before a booking the owner sees "starting soon". The cron runs every 15 minutes. */
export const UPCOMING_WINDOW_MS = 60 * 60_000;
/** A booking made this recently already produced "new booking": don't announce it twice. */
const FRESH_MS = 15 * 60_000;

/**
 * Adds a "starting soon" item for each confirmed booking that begins within the next hour.
 * Keyed by booking and start time: a cron run that repeats adds nothing, and a booking moved
 * to a new time can be announced again for that time.
 */
export async function queueUpcomingAlerts(db: D1Database, now: number): Promise<number> {
  const r = await db
    .prepare(
      `INSERT INTO notifications (id, business_id, user_id, type, title, body, booking_id, created_at)
       SELECT lower(hex(randomblob(16))), bk.business_id, NULL, 'booking_upcoming', ?1,
              json_object('startsAt', bk.starts_at), bk.id, ?2
         FROM bookings bk JOIN businesses biz ON biz.id = bk.business_id
        WHERE bk.status = 'confirmed' AND bk.starts_at > ?2 AND bk.starts_at <= ?3 AND bk.created_at <= ?4
          AND biz.status IN ('draft', 'published') AND biz.is_demo = 0
          AND NOT EXISTS (
            SELECT 1 FROM notifications n
             WHERE n.booking_id = bk.id AND n.type = 'booking_upcoming'
               AND json_extract(n.body, '$.startsAt') = bk.starts_at)`,
    )
    .bind(he.notifications.upcoming, now, now + UPCOMING_WINDOW_MS, now - FRESH_MS)
    .run();
  return r.meta.changes ?? 0;
}
