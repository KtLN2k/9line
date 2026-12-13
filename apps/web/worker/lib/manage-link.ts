import { b64url, fromB64url, newId, randomToken, sha256, timingSafeEqual } from './crypto';
import type { AppEnv } from './types';

/**
 * Customer "manage my booking" links.
 *
 * A link carries a 256-bit token. The database keeps only its SHA-256 (booking_tokens.token_hash),
 * so a copy of the database does not open anyone's booking.
 *
 * To put the same link in emails that are sent later, and again on every outbox retry, the token is
 * not random but derived: HMAC-SHA256(K, "manage:v1:" + tokenId), where tokenId is the token row's
 * random id and K is a key derived (HKDF) from the TOKEN_ENCRYPTION_KEY secret for this purpose
 * only. The email sender re-derives the token from the row id; nothing secret is stored or queued,
 * and a retry produces the identical email, so the provider's idempotency key still deduplicates it.
 *
 * Without TOKEN_ENCRYPTION_KEY the token is random (shown once, on the confirmation screen) and
 * emails say so instead of carrying a link.
 */

const keys = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> | null {
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = fromB64url(secret.trim().replace(/=+$/, ''));
  } catch {
    return null;
  }
  if (raw.length !== 32) return null;
  let k = keys.get(secret);
  if (!k) {
    k = crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']).then((base) =>
      crypto.subtle.deriveKey(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: new TextEncoder().encode('9line'),
          info: new TextEncoder().encode('booking-manage-link v1'),
        },
        base,
        { name: 'HMAC', hash: 'SHA-256', length: 256 },
        false,
        ['sign'],
      ),
    );
    keys.set(secret, k);
  }
  return k;
}

export function manageLinksDerivable(env: AppEnv['Bindings']): boolean {
  return Boolean(env.TOKEN_ENCRYPTION_KEY && hmacKey(env.TOKEN_ENCRYPTION_KEY));
}

async function derive(key: CryptoKey, tokenId: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`manage:v1:${tokenId}`));
  return b64url(mac);
}

/** A new token row id and its token. */
export async function issueManageToken(env: AppEnv['Bindings']): Promise<{ id: string; token: string }> {
  const id = newId();
  const key = env.TOKEN_ENCRYPTION_KEY ? hmacKey(env.TOKEN_ENCRYPTION_KEY) : null;
  return { id, token: key ? await derive(await key, id) : randomToken() };
}

/**
 * The live manage token of a booking, re-derived for an email; null when links are not derivable
 * (no key, a token issued before the key existed, or every token revoked or expired).
 */
export async function manageTokenFor(env: AppEnv['Bindings'], bookingId: string): Promise<string | null> {
  const key = env.TOKEN_ENCRYPTION_KEY ? hmacKey(env.TOKEN_ENCRYPTION_KEY) : null;
  if (!key) return null;
  const { results } = await env.DB.prepare(
    `SELECT id, token_hash FROM booking_tokens
      WHERE booking_id = ?1 AND scope = 'manage' AND revoked_at IS NULL AND expires_at > ?2
      ORDER BY created_at`,
  )
    .bind(bookingId, Date.now())
    .all<{ id: string; token_hash: string }>();
  const k = await key;
  for (const row of results) {
    const token = await derive(k, row.id);
    // Only a token that really is this row's (not a random one from before the key existed).
    if (timingSafeEqual(await sha256(token), row.token_hash)) return token;
  }
  return null;
}

// Recover the original request link only after SMS verification. Approval
// transfers this exact link to the booking, so existing devices keep working.
export async function pendingManageToken(env: AppEnv['Bindings'], id: string, hash: string) {
  const key = env.TOKEN_ENCRYPTION_KEY && hmacKey(env.TOKEN_ENCRYPTION_KEY);
  if (!key) return null;
  const token = await derive(await key, id);
  return timingSafeEqual(await sha256(token), hash) ? token : null;
}

/** Paths a customer email links to. The token travels in the path, never with other ids. */
export function manageUrls(origin: string, token: string) {
  return {
    manage: `${origin}/m/${token}`,
    reschedule: `${origin}/m/${token}?action=reschedule`,
    cancel: `${origin}/m/${token}?action=cancel`,
    ics: `${origin}/api/v1/public/manage/${token}/ics`,
  };
}
