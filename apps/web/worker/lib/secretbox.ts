import { b64url, fromB64url } from './crypto';
import type { AppEnv } from './types';

/**
 * AES-256-GCM for OAuth tokens at rest. The key is the TOKEN_ENCRYPTION_KEY secret: 32 random bytes,
 * base64 or base64url (`openssl rand -base64 32`). Each value is bound to its row (`context`, e.g. the
 * connection id) as additional data, so a ciphertext copied to another row does not decrypt.
 * Format: `v1.<iv>.<ciphertext+tag>`.
 */
const keyCache = new Map<string, Promise<CryptoKey>>();

function keyBytes(secret: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bytes = fromB64url(secret.trim().replace(/=+$/, ''));
    return bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}

export function encryptionConfigured(env: AppEnv['Bindings']): boolean {
  return Boolean(env.TOKEN_ENCRYPTION_KEY && keyBytes(env.TOKEN_ENCRYPTION_KEY));
}

function importKey(secret: string): Promise<CryptoKey> {
  let k = keyCache.get(secret);
  if (!k) {
    const raw = keyBytes(secret);
    if (!raw) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes, base64');
    k = crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    keyCache.set(secret, k);
  }
  return k;
}

export async function seal(env: AppEnv['Bindings'], plaintext: string, context: string): Promise<string> {
  const key = await importKey(env.TOKEN_ENCRYPTION_KEY ?? '');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(context) },
    key,
    new TextEncoder().encode(plaintext),
  );
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}

/** Null when the value is missing, malformed, from another row or sealed with another key. */
export async function open(
  env: AppEnv['Bindings'],
  sealed: string | null,
  context: string,
): Promise<string | null> {
  if (!sealed) return null;
  const [v, iv, ct] = sealed.split('.');
  if (v !== 'v1' || !iv || !ct) return null;
  try {
    const key = await importKey(env.TOKEN_ENCRYPTION_KEY ?? '');
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64url(iv), additionalData: new TextEncoder().encode(context) },
      key,
      fromB64url(ct),
    );
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}
