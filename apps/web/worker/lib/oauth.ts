import { b64url, randomToken, sha256 } from './crypto';
import { encryptionConfigured } from './secretbox';
import type { AppEnv } from './types';

export type OAuthProvider = 'google' | 'apple';

export function providerConfigured(env: AppEnv['Bindings'], p: OAuthProvider): boolean {
  if (p === 'google') return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  return Boolean(env.APPLE_CLIENT_ID) && appleSigningConfigured(env) && encryptionConfigured(env);
}

function appleSigningConfigured(env: AppEnv['Bindings']): boolean {
  return Boolean(env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY);
}

/** Sign in with Apple from the iOS app: the same Apple key, with the app's bundle id as client_id. */
export function appleNativeConfigured(env: AppEnv['Bindings']): boolean {
  return Boolean(env.APPLE_BUNDLE_ID) && providerConfigured(env, 'apple');
}

export function callbackUrl(env: AppEnv['Bindings'], origin: string, p: OAuthProvider): string {
  return `${env.APP_ENV === 'development' ? origin : env.PUBLIC_ORIGIN}/api/v1/auth/oauth/${p}/callback`;
}

/** Builds the provider authorization URL and stores state + PKCE verifier (hashed state key). */
export async function startAuthorization(
  env: AppEnv['Bindings'],
  p: OAuthProvider,
  redirectUri: string,
  returnTo: string | null,
): Promise<{ url: string; state: string }> {
  const state = randomToken();
  const verifier = randomToken(48);
  const nonce = randomToken(16);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO oauth_states (state_hash, provider, code_verifier, nonce, return_to, expires_at, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
  )
    .bind(await sha256(state), p, verifier, nonce, returnTo, now + 10 * 60_000, now)
    .run();

  if (p === 'google') {
    const q = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? '',
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, state };
  }
  const q = new URLSearchParams({
    client_id: env.APPLE_CLIENT_ID ?? '',
    redirect_uri: redirectUri,
    response_type: 'code',
    response_mode: 'form_post',
    scope: 'name email',
    state,
    nonce,
  });
  return { url: `https://appleid.apple.com/auth/authorize?${q}`, state };
}

export async function consumeState(
  env: AppEnv['Bindings'],
  p: OAuthProvider,
  state: string,
): Promise<{ verifier: string; nonce: string; returnTo: string | null } | null> {
  const hash = await sha256(state);
  const row = await env.DB.prepare(
    `DELETE FROM oauth_states WHERE state_hash = ?1 AND provider = ?2 AND purpose = 'login' AND expires_at > ?3
     RETURNING code_verifier, nonce, return_to`,
  )
    .bind(hash, p, Date.now())
    .first<{ code_verifier: string; nonce: string; return_to: string | null }>();
  return row ? { verifier: row.code_verifier, nonce: row.nonce, returnTo: row.return_to } : null;
}

export interface OAuthIdentity {
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  /** The client_id the code was redeemed with (Apple: Services ID on the web, bundle id in the app). */
  clientId: string;
  /** Apple's refresh token, kept (encrypted) only so account deletion can revoke it as Apple requires. */
  refreshToken: string | null;
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const part = jwt.split('.')[1] ?? '';
  return JSON.parse(
    new TextDecoder().decode(
      Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0)),
    ),
  );
}

/**
 * Exchange the code at the provider's token endpoint over TLS with our client secret. Per OIDC
 * Core §3.1.3.7 the ID token received directly from the token endpoint may be trusted without
 * signature validation; we still check issuer, audience, expiry and nonce.
 */
export function exchangeCode(
  env: AppEnv['Bindings'],
  p: OAuthProvider,
  code: string,
  redirectUri: string,
  verifier: string,
  nonce: string,
): Promise<OAuthIdentity | null> {
  // PKCE is used with Google only (the Apple authorization request carries no code_challenge).
  return redeemCode(env, p, code, { redirectUri, nonce, ...(p === 'google' ? { verifier } : {}) });
}

/**
 * The same exchange for a code that the iOS/Android app got from the system sign-in screen.
 * Google: the "server auth code", issued to our web client id, redeemed with the web redirect URI as
 * Google documents for apps that also have a web version. Apple: issued to the app's bundle id, redeemed
 * with a client secret for that id and no redirect URI. The code is single-use, bound to our client and
 * redeemed only here with our secret, so no nonce is involved; if the ID token carries one anyway, it is
 * ignored rather than trusted.
 */
export function exchangeNativeCode(
  env: AppEnv['Bindings'],
  p: OAuthProvider,
  code: string,
  webOrigin: string,
): Promise<OAuthIdentity | null> {
  return p === 'google'
    ? redeemCode(env, p, code, { redirectUri: callbackUrl(env, webOrigin, 'google') })
    : redeemCode(env, p, code, { clientId: env.APPLE_BUNDLE_ID ?? '' });
}

async function redeemCode(
  env: AppEnv['Bindings'],
  p: OAuthProvider,
  code: string,
  opts: { clientId?: string; redirectUri?: string; verifier?: string; nonce?: string },
): Promise<OAuthIdentity | null> {
  const clientId = opts.clientId ?? (p === 'google' ? env.GOOGLE_CLIENT_ID : env.APPLE_CLIENT_ID) ?? '';
  if (!clientId) return null;
  const params: Record<string, string> =
    p === 'google'
      ? {
          client_id: clientId,
          client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
          code,
          grant_type: 'authorization_code',
        }
      : {
          client_id: clientId,
          client_secret: await appleClientSecret(env, clientId),
          code,
          grant_type: 'authorization_code',
        };
  if (opts.redirectUri) params.redirect_uri = opts.redirectUri;
  if (opts.verifier) params.code_verifier = opts.verifier;
  const res = await fetch(
    p === 'google' ? 'https://oauth2.googleapis.com/token' : 'https://appleid.apple.com/auth/token',
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params),
    },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as { id_token?: string; refresh_token?: string };
  if (!json.id_token) return null;
  const claims = decodeJwtPayload(json.id_token);
  const issuers =
    p === 'google' ? ['https://accounts.google.com', 'accounts.google.com'] : ['https://appleid.apple.com'];
  if (!issuers.includes(String(claims.iss)) || claims.aud !== clientId) return null;
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now()) return null;
  if (opts.nonce !== undefined && claims.nonce !== opts.nonce) return null;
  if (typeof claims.sub !== 'string' || typeof claims.email !== 'string') return null;
  const email = claims.email.toLowerCase();
  const verified = claims.email_verified === true || claims.email_verified === 'true';
  // Google is authoritative for Gmail and managed Workspace addresses. For another mail
  // provider, Google's earlier verification isn't proof of current mailbox ownership.
  const workspace = typeof claims.hd === 'string' && claims.hd.length > 0;
  const authoritative = p !== 'google' || email.endsWith('@gmail.com') || workspace;
  return {
    subject: claims.sub,
    email,
    emailVerified: verified && authoritative,
    name: typeof claims.name === 'string' ? claims.name : null,
    clientId,
    refreshToken: p === 'apple' && typeof json.refresh_token === 'string' ? json.refresh_token : null,
  };
}

/**
 * Apple returns 200 both for a successful revocation and for a token already revoked.
 */
export async function revokeAppleToken(
  env: AppEnv['Bindings'],
  clientId: string,
  refreshToken: string,
): Promise<boolean> {
  if (!appleSigningConfigured(env)) return false;
  const res = await fetch('https://appleid.apple.com/auth/revoke', {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: await appleClientSecret(env, clientId),
      token: refreshToken,
      token_type_hint: 'refresh_token',
    }),
  }).catch(() => null);
  return Boolean(res?.ok);
}

/** Apple requires an ES256 JWT signed with the team's private key as the client secret. */
async function appleClientSecret(env: AppEnv['Bindings'], clientId: string): Promise<string> {
  const pem = (env.APPLE_PRIVATE_KEY ?? '').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (ch) => ch.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
  ]);
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const now = Math.floor(Date.now() / 1000);
  const head = enc({ alg: 'ES256', kid: env.APPLE_KEY_ID });
  const body = enc({
    iss: env.APPLE_TEAM_ID,
    iat: now,
    exp: now + 300,
    aud: 'https://appleid.apple.com',
    sub: clientId,
  });
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(`${head}.${body}`),
  );
  return `${head}.${body}.${b64url(sig)}`;
}
