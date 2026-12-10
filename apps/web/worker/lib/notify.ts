import { formatIsraeliPhone } from '@9line/shared';
import { runResyncPage } from './calendar-sync';
import { type EmailContent, emailConfigured, type SendResult, sendEmail } from './email';
import {
  type BookingEmailData,
  bookingCanceledEmail,
  bookingConfirmedEmail,
  bookingReminderEmail,
  bookingRescheduledEmail,
  type OwnerEvent,
  ownerBookingEmail,
  welcomeEmail,
} from './email-templates';
import { syncBookingToGoogle } from './google-calendar';
import { inboxAlertStmt } from './inbox';
import { manageTokenFor, manageUrls } from './manage-link';
import type { AppEnv } from './types';

interface OutboxRow {
  id: string;
  business_id: string | null;
  channel: string;
  template: string;
  payload_json: string;
  attempts: number;
}

interface BookingContext {
  id: string;
  starts_at: number;
  duration_minutes: number;
  status: string;
  service_name: string;
  price_agorot: number;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  business_name: string;
  slug: string;
  timezone: string;
  address: string | null;
  city: string | null;
  public_email: string | null;
  business_phone: string | null;
  cancel_window_minutes: number;
  email_new_booking: number | null;
  email_canceled: number | null;
  email_rescheduled: number | null;
}

export const MAX_ATTEMPTS = 5;
/** A row left in 'sending' this long was interrupted (the Worker stopped mid-send): try it again. */
const STUCK_MS = 10 * 60_000;

/**
 * Sends due email notifications and Google Calendar syncs. Runs after booking writes (waitUntil)
 * and from the cron handler. Failures are retried with exponential backoff up to MAX_ATTEMPTS;
 * each row carries a unique dedupe key, and emails go out with an idempotency key, so a retry
 * never sends the same message twice.
 */
export async function processOutbox(env: AppEnv['Bindings'], limit = 20): Promise<number> {
  const now = Date.now();
  await env.DB.prepare(
    `UPDATE notification_outbox SET status = 'pending', updated_at = ?1 WHERE status = 'sending' AND updated_at < ?2`,
  )
    .bind(now, now - STUCK_MS)
    .run();
  const { results } = await env.DB.prepare(
    `UPDATE notification_outbox SET status = 'sending', attempts = attempts + 1, updated_at = ?1
      WHERE id IN (SELECT id FROM notification_outbox WHERE status = 'pending' AND run_at <= ?1 ORDER BY run_at LIMIT ?2)
     RETURNING id, business_id, channel, template, payload_json, attempts`,
  )
    .bind(now, limit)
    .all<OutboxRow>();
  let sent = 0;
  for (const row of results) {
    const outcome = await (row.channel === 'calendar' ? syncCalendar(env, row) : deliver(env, row)).catch(
      () => 'provider_error' as const,
    );
    const status =
      outcome === 'sent'
        ? 'sent'
        : outcome === 'provider_error' && row.attempts < MAX_ATTEMPTS
          ? 'pending'
          : outcome === 'provider_error'
            ? 'dead'
            : 'canceled';
    if (outcome === 'sent') sent++;
    // Retries are used up: the owner should know this booking is missing from Google Calendar.
    if (status === 'dead' && row.channel === 'calendar' && row.business_id)
      await inboxAlertStmt(env.DB, row.business_id, 'calendar_sync_failed', now).run();
    await env.DB.prepare(
      `UPDATE notification_outbox SET status = ?2, last_error = ?3, run_at = ?4, updated_at = ?5 WHERE id = ?1`,
    )
      .bind(
        row.id,
        status,
        outcome === 'sent' ? null : outcome,
        status === 'pending' ? now + 2 ** row.attempts * 60_000 : now,
        now,
      )
      .run();
  }
  return sent;
}

async function syncCalendar(env: AppEnv['Bindings'], row: OutboxRow): Promise<string> {
  if (row.template === 'google_resync') return runResyncPage(env, row, syncBookingToGoogle);
  const { bookingId } = JSON.parse(row.payload_json) as { bookingId?: string };
  if (!bookingId) return 'stale';
  return syncBookingToGoogle(env, bookingId);
}

type Outcome =
  | 'sent'
  | 'not_configured'
  | 'no_recipient'
  | 'disabled'
  | 'stale'
  | 'provider_error'
  | 'rejected';

function outcomeOf(r: SendResult): Outcome {
  return r.ok ? 'sent' : r.reason;
}

async function deliver(env: AppEnv['Bindings'], row: OutboxRow): Promise<Outcome> {
  if (!emailConfigured(env)) return 'not_configured';
  const payload = JSON.parse(row.payload_json) as { bookingId?: string; userId?: string };
  const origin = env.PUBLIC_ORIGIN;

  if (row.template === 'user_welcome') {
    const u = await env.DB.prepare('SELECT email, name FROM users WHERE id = ?1 AND deleted_at IS NULL')
      .bind(payload.userId ?? '')
      .first<{ email: string; name: string | null }>();
    if (!u) return 'stale';
    return outcomeOf(
      await sendEmail(env, {
        to: u.email,
        idempotencyKey: row.id,
        ...welcomeEmail({ name: u.name, origin }),
      }),
    );
  }

  if (!payload.bookingId) return 'stale';
  const b = await env.DB.prepare(
    `SELECT bk.id, bk.starts_at, bk.duration_minutes, bk.status, bk.service_name, bk.price_agorot, c.name AS customer_name,
            c.email AS customer_email, c.phone_e164 AS customer_phone,
            biz.name AS business_name, biz.slug, biz.timezone, biz.cancel_window_minutes, p.address, p.city, p.public_email,
            p.phone AS business_phone,
            ns.email_new_booking, ns.email_canceled, ns.email_rescheduled
       FROM bookings bk
       JOIN customers c ON c.id = bk.customer_id
       JOIN businesses biz ON biz.id = bk.business_id
       LEFT JOIN business_profiles p ON p.business_id = biz.id
       LEFT JOIN notification_settings ns ON ns.business_id = biz.id
      WHERE bk.id = ?1`,
  )
    .bind(payload.bookingId)
    .first<BookingContext>();
  if (!b) return 'stale';

  let previousStartsAt: number | null = null;
  if (row.template.endsWith('booking_rescheduled')) {
    const ev = await env.DB.prepare(
      `SELECT data_json FROM booking_events WHERE booking_id = ?1 AND type = 'rescheduled' ORDER BY created_at DESC LIMIT 1`,
    )
      .bind(b.id)
      .first<{ data_json: string | null }>();
    try {
      previousStartsAt = (JSON.parse(ev?.data_json ?? '{}') as { from?: number }).from ?? null;
    } catch {
      previousStartsAt = null;
    }
  }
  const data: BookingEmailData = {
    businessName: b.business_name,
    slug: b.slug,
    serviceName: b.service_name,
    priceAgorot: b.price_agorot,
    startsAt: b.starts_at,
    timeZone: b.timezone,
    address: [b.address, b.city].filter(Boolean).join(', ') || null,
    customerName: b.customer_name,
    customerPhone: b.customer_phone ? formatIsraeliPhone(b.customer_phone) : null,
    bookingId: b.id,
    origin,
    previousStartsAt,
    durationMinutes: b.duration_minutes,
    businessPhone: b.business_phone,
    changeDeadline: b.starts_at - b.cancel_window_minutes * 60_000,
  };

  if (row.template.startsWith('owner_')) {
    const kind = row.template.slice(6) as OwnerEvent;
    const enabled =
      kind === 'booking_created'
        ? b.email_new_booking
        : kind === 'booking_canceled'
          ? b.email_canceled
          : b.email_rescheduled;
    if (enabled === 0) return 'disabled';
    const { results: owners } = await env.DB.prepare(
      `SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.business_id = ?1 AND m.role = 'business_owner' AND u.deleted_at IS NULL ORDER BY u.email`,
    )
      .bind(row.business_id)
      .all<{ email: string }>();
    if (owners.length === 0) return 'no_recipient';
    const content = ownerBookingEmail(kind, data);
    for (const [i, o] of owners.entries()) {
      // Each owner has its own key: a retry re-sends only to owners the provider has not accepted.
      const r = await sendEmail(env, { to: o.email, idempotencyKey: `${row.id}:${i}`, ...content });
      if (!r.ok) return r.reason;
    }
    return 'sent';
  }

  if (!b.customer_email) return 'no_recipient';
  // Re-derived on every attempt, so a retry sends the identical message (see manage-link.ts).
  if (row.template !== 'customer_booking_canceled' && b.status === 'confirmed') {
    const token = await manageTokenFor(env, b.id);
    data.manage = token ? manageUrls(origin, token) : null;
  }
  let content: EmailContent;
  switch (row.template) {
    case 'customer_booking_created':
      content = bookingConfirmedEmail(data);
      break;
    case 'customer_reminder':
      if (b.status !== 'confirmed' || b.starts_at < Date.now()) return 'stale';
      content = bookingReminderEmail(data);
      break;
    case 'customer_booking_rescheduled':
      content = bookingRescheduledEmail(data);
      break;
    case 'customer_booking_canceled':
      content = bookingCanceledEmail(data);
      break;
    default:
      return 'stale';
  }
  return outcomeOf(
    await sendEmail(env, {
      to: b.customer_email,
      // Replies go to the business when it published a contact email.
      replyTo: b.public_email,
      idempotencyKey: row.id,
      ...content,
    }),
  );
}
