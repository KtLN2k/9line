import { normalizeIsraeliPhone } from '@9line/shared';
import { he } from '@9line/shared/i18n';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { newId, randomToken, sha256 } from '../lib/crypto';
import { PHONE_ACCESS_COOKIE, phoneAccessHash, phoneCookieOptions } from '../lib/customer-phone-access';
import { ApiError, errorResponse } from '../lib/errors';
import { body } from '../lib/http';
import { hasMyBookingsViewKey } from '../lib/my-bookings-view';
import { rateLimit } from '../lib/ratelimit';
import { smsVerificationConfig, VERIFICATION_SID, verifyRequest } from '../lib/sms-verification';
import type { AppEnv } from '../lib/types';

const t = he.myBookings.phoneAccess;
const CODE_SECONDS = 10 * 60;
const SESSION_SECONDS = 30 * 60;
const MAX_ATTEMPTS = 5;

export const customerPhoneApi = new Hono<AppEnv>();
customerPhoneApi.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (c.get('client') === 'native' || !hasMyBookingsViewKey(c)) return errorResponse(c, 'FORBIDDEN');
  return next();
});
customerPhoneApi.use(
  '*',
  bodyLimit({ maxSize: 1024, onError: (c) => errorResponse(c, 'VALIDATION_FAILED') }),
);

const Phone = z.object({ phone: z.string().trim().min(7).max(20) });
const Code = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});
const Booking = z.object({ bookingId: z.string().min(1).max(64) });

customerPhoneApi.post('/start', async (c) => {
  const config = smsVerificationConfig(c.env);
  if (!config) throw new ApiError('BUSINESS_RULE', t.unavailable);
  const { phone: input } = await body(c, Phone);
  const phone = normalizeIsraeliPhone(input);
  if (!phone || !/^\+9725\d{8}$/.test(phone)) throw new ApiError('VALIDATION_FAILED', t.mobileInvalid);

  await rateLimit(c, 'customer-sms-start', { limit: 8, windowSeconds: 3600 });
  await rateLimit(c, 'customer-sms-resend', { limit: 1, windowSeconds: 60, key: phone });
  await rateLimit(c, 'customer-sms-phone', { limit: 4, windowSeconds: 3600, key: phone });
  await rateLimit(c, 'customer-sms-total', { limit: 60, windowSeconds: 3600, key: 'all' });
  await rateLimit(c, 'customer-sms-daily', { limit: 250, windowSeconds: 86_400, key: 'all' });
  // Sending is independent of whether there are bookings for the number.
  const sent = await verifyRequest(config, 'Verifications', { To: phone, Channel: 'sms' }).catch(() => null);
  if (!sent || sent.to !== phone || !VERIFICATION_SID.test(sent.sid) || sent.status !== 'pending') {
    throw new ApiError('INTERNAL', t.sendFailed);
  }

  const token = randomToken();
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM customer_phone_access WHERE expires_at <= ?1 OR token_hash = ?2').bind(
      now,
      await phoneAccessHash(c),
    ),
    c.env.DB.prepare(
      'INSERT INTO customer_phone_access (token_hash, phone_e164, verification_sid, expires_at) VALUES (?1, ?2, ?3, ?4)',
    ).bind(await sha256(token), phone, sent.sid, now + CODE_SECONDS * 1000),
  ]);
  setCookie(c, PHONE_ACCESS_COOKIE, token, { ...phoneCookieOptions(c), maxAge: CODE_SECONDS });
  return c.json({ ok: true });
});

customerPhoneApi.post('/verify', async (c) => {
  const config = smsVerificationConfig(c.env);
  if (!config) throw new ApiError('BUSINESS_RULE', t.unavailable);
  const { code } = await body(c, Code);
  const hash = await phoneAccessHash(c);
  await rateLimit(c, 'customer-sms-verify', { limit: 25, windowSeconds: 3600 });
  const challenge = await c.env.DB.prepare(
    `UPDATE customer_phone_access SET attempts = attempts + 1
     WHERE token_hash = ?1 AND expires_at > ?2 AND verification_sid IS NOT NULL AND attempts < ?3
     RETURNING phone_e164, verification_sid`,
  )
    .bind(hash, Date.now(), MAX_ATTEMPTS)
    .first<{ phone_e164: string; verification_sid: string }>();
  if (!challenge) throw new ApiError('VALIDATION_FAILED', t.restart);
  const result = await verifyRequest(config, 'VerificationCheck', {
    VerificationSid: challenge.verification_sid,
    Code: code,
  }).catch(() => {
    throw new ApiError('INTERNAL', t.checkFailed);
  });
  if (
    result?.status !== 'approved' ||
    result.to !== challenge.phone_e164 ||
    result.sid !== challenge.verification_sid
  ) {
    throw new ApiError('VALIDATION_FAILED', result ? t.wrongCode : t.restart);
  }

  const token = randomToken();
  const now = Date.now();
  const verified = await c.env.DB.prepare(
    `UPDATE customer_phone_access
     SET token_hash = ?1, verification_sid = NULL, expires_at = ?2
     WHERE token_hash = ?3 AND verification_sid = ?4 AND expires_at > ?5
     RETURNING token_hash`,
  )
    .bind(await sha256(token), now + SESSION_SECONDS * 1000, hash, challenge.verification_sid, now)
    .first();
  if (!verified) throw new ApiError('VALIDATION_FAILED', t.restart);
  setCookie(c, PHONE_ACCESS_COOKIE, token, { ...phoneCookieOptions(c), maxAge: SESSION_SECONDS });
  return c.json({ ok: true });
});

customerPhoneApi.post('/logout', async (c) => {
  const hash = await phoneAccessHash(c);
  if (hash)
    await c.env.DB.prepare('DELETE FROM customer_phone_access WHERE token_hash = ?1').bind(hash).run();
  deleteCookie(c, PHONE_ACCESS_COOKIE, phoneCookieOptions(c));
  return c.json({ ok: true });
});

customerPhoneApi.get('/', async (c) => {
  if (!smsVerificationConfig(c.env)) return c.json({ enabled: false, expiresAt: null, bookings: [] });
  const hash = await phoneAccessHash(c);
  const now = Date.now();
  const access =
    hash &&
    (await c.env.DB.prepare(
      `SELECT expires_at FROM customer_phone_access
     WHERE token_hash = ?1 AND verification_sid IS NULL AND expires_at > ?2`,
    )
      .bind(hash, now)
      .first<{ expires_at: number }>());
  if (!access) return c.json({ enabled: true, expiresAt: null, bookings: [] });
  const { results } = await c.env.DB.prepare(
    `SELECT bk.id, bk.starts_at AS startsAt, bk.ends_at AS endsAt, bk.service_name AS serviceName,
            biz.name AS businessName, biz.timezone
     FROM customer_phone_access a
     JOIN customers cu ON cu.phone_e164 = a.phone_e164
     JOIN bookings bk ON bk.customer_id = cu.id
     JOIN businesses biz ON biz.id = bk.business_id
     WHERE a.token_hash = ?1 AND bk.status = 'confirmed' AND bk.ends_at > ?2
     ORDER BY bk.starts_at, bk.id`,
  )
    .bind(hash, now)
    .all();
  return c.json({ enabled: true, expiresAt: access.expires_at, bookings: results });
});

customerPhoneApi.post('/manage', async (c) => {
  if (!smsVerificationConfig(c.env)) throw new ApiError('BUSINESS_RULE', t.unavailable);
  const hash = await phoneAccessHash(c);
  if (!hash) throw new ApiError('UNAUTHENTICATED', t.restart);
  await rateLimit(c, 'customer-sms-manage', { limit: 40, windowSeconds: 300 });
  const { bookingId } = await body(c, Booking);
  const token = randomToken();
  const inserted = await c.env.DB.prepare(
    `INSERT INTO booking_tokens (id, business_id, booking_id, token_hash, expires_at, created_at, phone_access_hash)
     SELECT ?1, bk.business_id, bk.id, ?2, a.expires_at, ?3, a.token_hash
     FROM customer_phone_access a
     JOIN customers cu ON cu.phone_e164 = a.phone_e164
     JOIN bookings bk ON bk.customer_id = cu.id
     WHERE a.token_hash = ?4 AND a.verification_sid IS NULL AND a.expires_at > ?3
       AND bk.id = ?5 AND bk.status = 'confirmed' AND bk.ends_at > ?3
     RETURNING id`,
  )
    .bind(newId(), await sha256(token), Date.now(), hash, bookingId)
    .first();
  if (!inserted) throw new ApiError('NOT_FOUND', t.bookingUnavailable);
  return c.json({ token });
});
