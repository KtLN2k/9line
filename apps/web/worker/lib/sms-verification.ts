import type { OptionalConfig } from './types';

export function smsVerificationConfig(env: OptionalConfig) {
  const { TWILIO_VERIFY_SERVICE_SID: service, TWILIO_API_KEY_SID: key, TWILIO_API_KEY_SECRET: secret } = env;
  return service && /^VA[\da-f]{32}$/i.test(service) && key && secret ? { service, key, secret } : null;
}

export const VERIFICATION_SID = /^VE[\da-f]{32}$/i;

export async function verifyRequest(
  { service, key, secret }: NonNullable<ReturnType<typeof smsVerificationConfig>>,
  resource: 'Verifications' | 'VerificationCheck',
  fields: Record<string, string>,
) {
  const response = await fetch(`https://verify.twilio.com/v2/Services/${service}/${resource}`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${btoa(`${key}:${secret}`)}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(fields),
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (resource === 'VerificationCheck' && response.status === 404) return null;
    throw new Error('SMS verification provider unavailable');
  }
  return response.json<{ sid: string; to: string; status: string }>();
}
