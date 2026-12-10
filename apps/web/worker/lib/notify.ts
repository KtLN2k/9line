import { formatLongDate, formatPrice, formatTime } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { type EmailMessage, emailConfigured, sendEmail } from './email';
import { syncBookingToGoogle } from './google-calendar';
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
  status: string;
  service_name: string;
  price_agorot: number;
  customer_name: string;
  customer_email: string | null;
  business_name: string;
  slug: string;
  timezone: string;
  address: string | null;
  email_new_booking: number | null;
  email_canceled: number | null;
  email_rescheduled: number | null;
}

const MAX_ATTEMPTS = 5;

/**
 * Sends due email notifications and Google Calendar syncs. Runs after booking writes (waitUntil)
 * and from the cron handler. Failures are retried with exponential backoff up to MAX_ATTEMPTS.
 * Without an email provider nothing is sent: rows are closed with `not_configured` so the admin
 * view shows the truth instead of a growing queue.
 */
export async function processOutbox(env: AppEnv['Bindings'], limit = 20): Promise<number> {
  const now = Date.now();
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
  const { bookingId } = JSON.parse(row.payload_json) as { bookingId?: string };
  if (!bookingId) return 'stale';
  return syncBookingToGoogle(env, bookingId);
}

async function deliver(
  env: AppEnv['Bindings'],
  row: OutboxRow,
): Promise<'sent' | 'not_configured' | 'no_recipient' | 'disabled' | 'stale' | 'provider_error'> {
  if (!emailConfigured(env)) return 'not_configured';
  const { bookingId } = JSON.parse(row.payload_json) as { bookingId?: string };
  if (!bookingId) return 'stale';
  const b = await env.DB.prepare(
    `SELECT bk.id, bk.starts_at, bk.status, bk.service_name, bk.price_agorot, c.name AS customer_name, c.email AS customer_email,
            biz.name AS business_name, biz.slug, biz.timezone, p.address,
            ns.email_new_booking, ns.email_canceled, ns.email_rescheduled
       FROM bookings bk
       JOIN customers c ON c.id = bk.customer_id
       JOIN businesses biz ON biz.id = bk.business_id
       LEFT JOIN business_profiles p ON p.business_id = biz.id
       LEFT JOIN notification_settings ns ON ns.business_id = biz.id
      WHERE bk.id = ?1`,
  )
    .bind(bookingId)
    .first<BookingContext>();
  if (!b) return 'stale';
  const when = `${formatLongDate(b.starts_at, b.timezone)} · ${formatTime(b.starts_at, b.timezone)}`;
  const n = he.notifications;
  const origin = env.PUBLIC_ORIGIN;

  if (row.template.startsWith('owner_')) {
    const kind = row.template.slice(6);
    const enabled =
      kind === 'booking_created'
        ? b.email_new_booking
        : kind === 'booking_canceled'
          ? b.email_canceled
          : b.email_rescheduled;
    if (enabled === 0) return 'disabled';
    const { results: owners } = await env.DB.prepare(
      `SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.business_id = ?1 AND m.role = 'business_owner' AND u.deleted_at IS NULL`,
    )
      .bind(row.business_id)
      .all<{ email: string }>();
    if (owners.length === 0) return 'no_recipient';
    const title =
      kind === 'booking_created' ? n.newBooking : kind === 'booking_canceled' ? n.canceled : n.rescheduled;
    for (const o of owners) {
      const r = await sendEmail(env, {
        to: o.email,
        subject: `${title} · ${b.customer_name}`,
        lines: [`${b.customer_name} — ${b.service_name}`, when],
        action: { label: n.openCalendar, url: `${origin}/app/calendar` },
      });
      if (!r.ok) return r.reason;
    }
    return 'sent';
  }

  if (!b.customer_email) return 'no_recipient';
  if (row.template === 'customer_reminder' && b.status !== 'confirmed') return 'stale';
  const msg: EmailMessage = {
    to: b.customer_email,
    subject:
      row.template === 'customer_booking_canceled'
        ? `${n.customerCanceled} · ${b.business_name}`
        : row.template === 'customer_reminder'
          ? `${n.customerReminder} · ${b.business_name}`
          : row.template === 'customer_booking_rescheduled'
            ? `${n.customerRescheduled} · ${b.business_name}`
            : `${n.customerConfirmed} · ${b.business_name}`,
    lines: [
      `${b.business_name} — ${b.service_name} (${formatPrice(b.price_agorot)})`,
      when,
      ...(b.address ? [b.address] : []),
      n.manageHint,
    ],
    action: { label: n.viewBusiness, url: `${origin}/b/${b.slug}` },
  };
  const r = await sendEmail(env, msg);
  return r.ok ? 'sent' : r.reason;
}
