import { formatIsraeliPhone, formatLongDate, formatTime } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { bookingEmailEnabled } from './booking-email';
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
  ownerRequestEmail,
  requestClosedEmail,
  welcomeEmail,
} from './email-templates';
import { syncBookingToGoogle } from './google-calendar';
import { inboxAlertStmt } from './inbox';
import { manageTokenFor, manageUrls } from './manage-link';
import { type PushDevice, sendPush } from './push';
import type { AppEnv } from './types';
import { sendWebPush, type WebPushSubscription } from './webpush';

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
  ends_at: number;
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
 * Sends due emails, phone notifications and Google Calendar syncs. Runs after booking writes (waitUntil)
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
    const outcome = await (row.channel === 'calendar'
      ? syncCalendar(env, row)
      : row.channel === 'push'
        ? deliverPush(env, row)
        : deliver(env, row)
    ).catch(() => 'provider_error' as const);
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

const PUSH_TITLE: Record<OwnerEvent, string> = {
  booking_created: 'תור חדש',
  booking_canceled: 'תור בוטל',
  booking_rescheduled: 'תור הוזז',
};

/** The words on an owner's phone notification for a booking change. */
export function ownerPushText(
  kind: OwnerEvent,
  b: { customerName: string; serviceName: string; startsAt: number; timeZone: string },
): { title: string; body: string } {
  const when = `${formatLongDate(b.startsAt, b.timeZone)} ב־${formatTime(b.startsAt, b.timeZone)}`;
  return { title: `${PUSH_TITLE[kind]} · ${b.customerName}`, body: `${b.serviceName}, ${when}` };
}

/** The words on an owner's notification for a booking request that waits for their answer. */
export function ownerRequestPushText(b: {
  customerName: string;
  serviceName: string;
  startsAt: number;
  timeZone: string;
}): { title: string; body: string } {
  const when = `${formatLongDate(b.startsAt, b.timeZone)} ב־${formatTime(b.startsAt, b.timeZone)}`;
  return { title: `${he.requests.pushTitle} · ${b.customerName}`, body: `${b.serviceName}, ${when}` };
}

/**
 * Phone notifications to the business's owners, except whoever made the change. Devices that
 * received it are noted in the row, so a retry after a partial failure reaches only the others.
 */
async function deliverPush(env: AppEnv['Bindings'], row: OutboxRow): Promise<Outcome> {
  const payload = JSON.parse(row.payload_json) as {
    bookingId?: string;
    requestId?: string;
    actorUserId?: string | null;
    startsAt?: number;
    done?: string[];
  };
  const isRequest = row.template === 'owner_booking_requested';
  if (isRequest ? !payload.requestId : !payload.bookingId || !row.template.startsWith('owner_'))
    return 'stale';
  const kind = row.template.slice(6) as OwnerEvent;
  if (!isRequest && !(kind in PUSH_TITLE)) return 'stale';
  const b = await env.DB.prepare(
    isRequest
      ? `SELECT r.id, r.starts_at, r.service_name, biz.timezone, c.name AS customer_name
           FROM booking_requests r JOIN businesses biz ON biz.id = r.business_id JOIN customers c ON c.id = r.customer_id
          WHERE r.id = ?1 AND r.business_id = ?2 AND r.status = 'pending'`
      : `SELECT bk.id, bk.starts_at, bk.service_name, biz.timezone, c.name AS customer_name
           FROM bookings bk JOIN businesses biz ON biz.id = bk.business_id JOIN customers c ON c.id = bk.customer_id
          WHERE bk.id = ?1 AND bk.business_id = ?2`,
  )
    .bind(isRequest ? payload.requestId : payload.bookingId, row.business_id)
    .first<{
      id: string;
      starts_at: number;
      service_name: string;
      timezone: string;
      customer_name: string;
    }>();
  if (!b) return 'stale';
  const { results: devices } = await env.DB.prepare(
    `SELECT pd.id, pd.platform, pd.token FROM push_devices pd
       JOIN memberships m ON m.user_id = pd.user_id
       JOIN users u ON u.id = pd.user_id
      WHERE m.business_id = ?1 AND m.role = 'business_owner' AND u.deleted_at IS NULL AND u.blocked_at IS NULL
        AND pd.user_id IS NOT ?2
      ORDER BY pd.id`,
  )
    .bind(row.business_id, payload.actorUserId ?? null)
    .all<PushDevice>();
  const { results: browsers } = await env.DB.prepare(
    `SELECT ws.id, ws.endpoint, ws.p256dh, ws.auth FROM web_push_subscriptions ws
       JOIN memberships m ON m.user_id = ws.user_id
       JOIN users u ON u.id = ws.user_id
      WHERE m.business_id = ?1 AND m.role = 'business_owner' AND u.deleted_at IS NULL AND u.blocked_at IS NULL
        AND ws.user_id IS NOT ?2
      ORDER BY ws.id`,
  )
    .bind(row.business_id, payload.actorUserId ?? null)
    .all<WebPushSubscription>();
  const done = new Set(payload.done ?? []);
  const todo = devices.filter((d) => !done.has(d.id));
  const browserTodo = browsers.filter((d) => !done.has(d.id));
  if (devices.length === 0 && browsers.length === 0) return 'no_recipient';
  const text = {
    customerName: b.customer_name,
    serviceName: b.service_name,
    startsAt: payload.startsAt ?? b.starts_at,
    timeZone: b.timezone,
  };
  const message = {
    ...(isRequest ? ownerRequestPushText(text) : ownerPushText(kind, text)),
    path: isRequest
      ? `/app?business=${row.business_id}`
      : `/app/bookings?booking=${b.id}&business=${row.business_id}`,
    collapseId: row.id,
  };
  let failed = false;
  let configured = done.size > 0;
  for (const d of todo) {
    const r = await sendPush(env, d, message).catch(() => 'error' as const);
    if (r === 'sent') done.add(d.id);
    else if (r === 'gone') await env.DB.prepare('DELETE FROM push_devices WHERE id = ?1').bind(d.id).run();
    else if (r === 'error') failed = true;
    if (r !== 'not_configured') configured = true;
  }
  for (const w of browserTodo) {
    const r = await sendWebPush(env, w, {
      ...message,
      title: isRequest ? he.requests.pushTitle : PUSH_TITLE[kind],
      body: `${formatLongDate(text.startsAt, text.timeZone)} ב־${formatTime(text.startsAt, text.timeZone)}`,
    }).catch(() => 'error' as const);
    if (r === 'sent') done.add(w.id);
    else if (r === 'gone')
      await env.DB.prepare('DELETE FROM web_push_subscriptions WHERE id = ?1').bind(w.id).run();
    else if (r === 'error') failed = true;
    if (r !== 'not_configured') configured = true;
  }
  if (failed) {
    await env.DB.prepare('UPDATE notification_outbox SET payload_json = ?2 WHERE id = ?1')
      .bind(row.id, JSON.stringify({ ...payload, done: [...done] }))
      .run();
    return 'provider_error';
  }
  if (!configured) return 'not_configured';
  return done.size > 0 ? 'sent' : 'no_recipient';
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
  // Also suppress messages queued before the pause.
  if (row.template !== 'user_welcome' && !(await bookingEmailEnabled(env.DB))) return 'disabled';
  if (!emailConfigured(env)) return 'not_configured';
  const payload = JSON.parse(row.payload_json) as { bookingId?: string; userId?: string };
  const origin = env.PUBLIC_ORIGIN;

  if (row.template === 'user_welcome') {
    const u = await env.DB.prepare(
      'SELECT email, name FROM users WHERE id = ?1 AND deleted_at IS NULL AND blocked_at IS NULL',
    )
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

  if (row.template === 'owner_booking_requested' || row.template.startsWith('customer_request_'))
    return deliverRequestEmail(env, row);

  if (!payload.bookingId) return 'stale';
  const b = await env.DB.prepare(
    `SELECT bk.id, bk.starts_at, bk.ends_at, bk.duration_minutes, bk.status, bk.service_name, bk.price_agorot, c.name AS customer_name,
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
    endsAt: b.ends_at,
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
        WHERE m.business_id = ?1 AND m.role = 'business_owner'
          AND u.deleted_at IS NULL AND u.blocked_at IS NULL ORDER BY u.email`,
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

/** Emails about a booking request: to the owners when it comes in, to the customer when it closes. */
async function deliverRequestEmail(env: AppEnv['Bindings'], row: OutboxRow): Promise<Outcome> {
  const { requestId } = JSON.parse(row.payload_json) as { requestId?: string };
  if (!requestId) return 'stale';
  const r = await env.DB.prepare(
    `SELECT r.id, r.status, r.starts_at, r.ends_at, r.duration_minutes, r.service_name, r.price_agorot, r.expires_at,
            c.name AS customer_name, c.email AS customer_email, c.phone_e164 AS customer_phone,
            biz.name AS business_name, biz.slug, biz.timezone, biz.cancel_window_minutes, p.address, p.city, p.public_email,
            p.phone AS business_phone, ns.email_new_booking
       FROM booking_requests r
       JOIN customers c ON c.id = r.customer_id
       JOIN businesses biz ON biz.id = r.business_id
       LEFT JOIN business_profiles p ON p.business_id = biz.id
       LEFT JOIN notification_settings ns ON ns.business_id = biz.id
      WHERE r.id = ?1`,
  )
    .bind(requestId)
    .first<
      Omit<BookingContext, 'id' | 'email_canceled' | 'email_rescheduled'> & {
        id: string;
        expires_at: number;
      }
    >();
  if (!r) return 'stale';
  const data: BookingEmailData = {
    businessName: r.business_name,
    slug: r.slug,
    serviceName: r.service_name,
    priceAgorot: r.price_agorot,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    timeZone: r.timezone,
    address: [r.address, r.city].filter(Boolean).join(', ') || null,
    customerName: r.customer_name,
    customerPhone: r.customer_phone ? formatIsraeliPhone(r.customer_phone) : null,
    bookingId: r.id,
    origin: env.PUBLIC_ORIGIN,
    previousStartsAt: null,
    durationMinutes: r.duration_minutes,
    businessPhone: r.business_phone,
    changeDeadline: r.starts_at - r.cancel_window_minutes * 60_000,
  };
  if (row.template === 'owner_booking_requested') {
    if (r.status !== 'pending') return 'stale';
    if (r.email_new_booking === 0) return 'disabled';
    const { results: owners } = await env.DB.prepare(
      `SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.business_id = ?1 AND m.role = 'business_owner'
          AND u.deleted_at IS NULL AND u.blocked_at IS NULL ORDER BY u.email`,
    )
      .bind(row.business_id)
      .all<{ email: string }>();
    if (owners.length === 0) return 'no_recipient';
    const content = ownerRequestEmail(data, r.expires_at);
    for (const [i, o] of owners.entries()) {
      const res = await sendEmail(env, { to: o.email, idempotencyKey: `${row.id}:${i}`, ...content });
      if (!res.ok) return res.reason;
    }
    return 'sent';
  }
  if (!r.customer_email) return 'no_recipient';
  const how = row.template === 'customer_request_declined' ? 'declined' : 'expired';
  return outcomeOf(
    await sendEmail(env, {
      to: r.customer_email,
      replyTo: r.public_email,
      idempotencyKey: row.id,
      ...requestClosedEmail(data, how),
    }),
  );
}
