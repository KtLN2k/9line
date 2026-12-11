import { newId } from './crypto';
import { log } from './log';
import { type OAuthIdentity, revokeAppleToken } from './oauth';
import { open, seal } from './secretbox';
import type { AppEnv } from './types';

const MINUTE = 60_000;
const RETENTION_MS = 7 * 24 * 60 * MINUTE;
const LEASE_MS = 2 * MINUTE;

export async function appleTokenStmt(
  env: AppEnv['Bindings'],
  accountId: string,
  identity: OAuthIdentity,
): Promise<D1PreparedStatement | null> {
  if (!identity.refreshToken) return null;
  const id = newId();
  return env.DB.prepare(
    `INSERT INTO apple_auth_tokens (id, auth_account_id, client_id, refresh_token_enc)
     VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (auth_account_id, client_id)
     DO UPDATE SET id = excluded.id, refresh_token_enc = excluded.refresh_token_enc`,
  ).bind(
    id,
    accountId,
    identity.clientId,
    await seal(env, identity.refreshToken, `apple:${id}:${identity.clientId}`),
  );
}

/** Run in the same D1 batch as user deletion, before the account and its tokens cascade away. */
export function queueAppleRevocations(db: D1Database, userId: string, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO apple_revocations (id, client_id, refresh_token_enc, next_attempt_at, expires_at)
     SELECT t.id, t.client_id, t.refresh_token_enc, ?2, ?3
       FROM apple_auth_tokens t JOIN auth_accounts a ON a.id = t.auth_account_id
       WHERE a.user_id = ?1`,
    )
    .bind(userId, now, now + RETENTION_MS);
}

interface Revocation {
  id: string;
  client_id: string;
  refresh_token_enc: string;
  attempts: number;
}

export async function processAppleRevocations(env: AppEnv['Bindings'], now = Date.now()): Promise<void> {
  const expired = await env.DB.prepare('DELETE FROM apple_revocations WHERE expires_at <= ?1')
    .bind(now)
    .run();
  if (expired.meta.changes) log('warn', 'apple_revocations_expired', { count: expired.meta.changes });

  // Claim the batch atomically. A Worker interrupted in flight leaves each job eligible after its lease.
  const { results } = await env.DB.prepare(
    `UPDATE apple_revocations SET attempts = attempts + 1, next_attempt_at = ?2
      WHERE id IN (
        SELECT id FROM apple_revocations WHERE next_attempt_at <= ?1 ORDER BY next_attempt_at LIMIT 10
      )
      RETURNING id, client_id, refresh_token_enc, attempts`,
  )
    .bind(now, now + LEASE_MS)
    .all<Revocation>();

  await Promise.all(
    results.map(async (job) => {
      const token = await open(env, job.refresh_token_enc, `apple:${job.id}:${job.client_id}`);
      const revoked = token ? await revokeAppleToken(env, job.client_id, token).catch(() => false) : false;
      if (revoked) {
        await env.DB.prepare('DELETE FROM apple_revocations WHERE id = ?1 AND attempts = ?2')
          .bind(job.id, job.attempts)
          .run();
        return;
      }
      const delay = Math.min(2 ** job.attempts, 360) * MINUTE;
      await env.DB.prepare(
        'UPDATE apple_revocations SET next_attempt_at = ?3 WHERE id = ?1 AND attempts = ?2',
      )
        .bind(job.id, job.attempts, now + delay)
        .run();
    }),
  );
}
