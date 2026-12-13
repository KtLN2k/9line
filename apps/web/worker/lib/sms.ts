import { log } from './log';
import type { AppEnv } from './types';

/**
 * One-time SMS codes through Twilio Verify, used only so a customer without an account can see their
 * bookings under their phone number. Twilio keeps the code, its expiry and the number of tries; the
 * Worker never sees or stores it. Without the three secrets the feature reports itself as off.
 */
export function smsConfigured(env: AppEnv['Bindings']): boolean {
  return Boolean(
    env.TWILIO_ACCOUNT_SID?.trim() && env.TWILIO_AUTH_TOKEN?.trim() && env.TWILIO_VERIFY_SERVICE_SID?.trim(),
  );
}

/** Israeli mobile numbers only (+9725…): codes never go to landlines, VoIP or abroad. */
export function isIsraeliMobile(e164: string): boolean {
  return /^\+9725\d{8}$/.test(e164);
}

function verifyUrl(env: AppEnv['Bindings'], path: string): string {
  const service = encodeURIComponent(env.TWILIO_VERIFY_SERVICE_SID?.trim() ?? '');
  return `https://verify.twilio.com/v2/Services/${service}${path ? `/${path}` : ''}`;
}

function authHeader(env: AppEnv['Bindings']): string {
  return `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID?.trim()}:${env.TWILIO_AUTH_TOKEN?.trim()}`)}`;
}

// Never log the raw Twilio response. Its message and URL can contain the phone or account details.
async function failure(operation: 'send' | 'check' | 'service', res?: Response, invalidResponse = false) {
  const data = res ? ((await res.json().catch(() => null)) as { code?: unknown } | null) : null;
  const code = data?.code;
  log('warn', 'twilio_verify_failed', {
    operation,
    status: res?.status ?? (invalidResponse ? 'unexpected_response' : 'network'),
    providerCode:
      typeof code === 'number' && Number.isInteger(code) && code >= 10000 && code <= 99999 ? code : null,
  });
}

/** Read-only account and Verify service check. No phone number, no verification and no SMS. */
export async function verifyServiceStatus(env: AppEnv['Bindings']) {
  if (!smsConfigured(env)) return 'missing';
  try {
    const res = await fetch(verifyUrl(env, ''), {
      headers: { authorization: authHeader(env) },
      redirect: 'manual',
    });
    if (!res.ok) {
      await failure('service', res);
      if (res.status === 401 || res.status === 403) return 'auth';
      if (res.status === 404) return 'service';
      return 'unavailable';
    }
    const data = (await res.json()) as { sid?: string; account_sid?: string };
    return data.sid === env.TWILIO_VERIFY_SERVICE_SID?.trim() &&
      data.account_sid === env.TWILIO_ACCOUNT_SID?.trim()
      ? 'connected'
      : 'service';
  } catch {
    await failure('service');
    return 'unavailable';
  }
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
      redirect: 'manual',
      headers: { authorization: authHeader(env), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: e164, Channel: 'sms', Locale: 'he' }).toString(),
    });
  } catch {
    await failure('send');
    return { ok: false, reason: 'provider_error' };
  }
  if (res.ok) {
    const data = (await res.json().catch(() => null)) as { status?: string } | null;
    if (data?.status === 'pending') return { ok: true };
    await failure('send', undefined, true);
    return { ok: false, reason: 'provider_error' };
  }
  await failure('send', res);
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
      redirect: 'manual',
      headers: { authorization: authHeader(env), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: e164, Code: code }).toString(),
    });
  } catch {
    await failure('check');
    return 'provider_error';
  }
  if (res.status >= 500 || [401, 403, 429].includes(res.status)) {
    await failure('check', res);
    return 'provider_error';
  }
  if (!res.ok) return 'wrong';
  const data = (await res.json().catch(() => null)) as { status?: string } | null;
  return data?.status === 'approved' ? 'approved' : 'wrong';
}
