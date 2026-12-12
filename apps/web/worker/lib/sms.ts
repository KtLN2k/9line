import type { AppEnv } from './types';

/**
 * One-time SMS codes through Twilio Verify, used only so a customer without an account can see their
 * bookings under their phone number. Twilio keeps the code, its expiry and the number of tries; the
 * Worker never sees or stores it. Without the three secrets the feature reports itself as off.
 */
export function smsConfigured(env: AppEnv['Bindings']): boolean {
  return Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID);
}

/** Israeli mobile numbers only (+9725…): codes never go to landlines, VoIP or abroad. */
export function isIsraeliMobile(e164: string): boolean {
  return /^\+9725\d{8}$/.test(e164);
}

function verifyUrl(env: AppEnv['Bindings'], path: string): string {
  const service = encodeURIComponent(env.TWILIO_VERIFY_SERVICE_SID ?? '');
  return `https://verify.twilio.com/v2/Services/${service}/${path}`;
}

function authHeader(env: AppEnv['Bindings']): string {
  return `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`;
}

export type SmsStartResult =
  | { ok: true }
  | { ok: false; reason: 'not_configured' | 'provider_error' | 'rejected' };

/** Asks Twilio to text a new code to the number. 4xx (bad number, blocked) is `rejected`. */
export async function sendSmsCode(env: AppEnv['Bindings'], e164: string): Promise<SmsStartResult> {
  if (!smsConfigured(env)) return { ok: false, reason: 'not_configured' };
  let res: Response;
  try {
    res = await fetch(verifyUrl(env, 'Verifications'), {
      method: 'POST',
      headers: { authorization: authHeader(env), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: e164, Channel: 'sms', Locale: 'he' }).toString(),
    });
  } catch {
    return { ok: false, reason: 'provider_error' };
  }
  if (res.ok) return { ok: true };
  if (res.status === 429 || res.status >= 500) return { ok: false, reason: 'provider_error' };
  return { ok: false, reason: 'rejected' };
}

export type SmsCheckResult = 'approved' | 'wrong' | 'provider_error';

/**
 * Checks a code with Twilio. A wrong code, an expired one, or one already used or tried too many
 * times all come back as `wrong`; the customer asks for a new code.
 */
export async function checkSmsCode(
  env: AppEnv['Bindings'],
  e164: string,
  code: string,
): Promise<SmsCheckResult> {
  if (!smsConfigured(env)) return 'provider_error';
  let res: Response;
  try {
    res = await fetch(verifyUrl(env, 'VerificationCheck'), {
      method: 'POST',
      headers: { authorization: authHeader(env), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: e164, Code: code }).toString(),
    });
  } catch {
    return 'provider_error';
  }
  if (res.status >= 500) return 'provider_error';
  if (!res.ok) return 'wrong';
  const data = (await res.json().catch(() => null)) as { status?: string } | null;
  return data?.status === 'approved' ? 'approved' : 'wrong';
}
