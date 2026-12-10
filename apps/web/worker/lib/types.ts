/** Optional secrets and vars. Absent ⇒ the matching feature reports itself as not configured. */
export interface OptionalConfig {
  /** Transactional email via Resend's HTTP API (`wrangler secret put RESEND_API_KEY`). */
  RESEND_API_KEY?: string;
  /** e.g. "9line <no-reply@your-domain>" — must be a verified sender at the provider. */
  EMAIL_FROM?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Apple Services ID (client_id), Team ID, Key ID and the .p8 private key (PKCS#8 PEM). */
  APPLE_CLIENT_ID?: string;
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  APPLE_PRIVATE_KEY?: string;
  /** 32 random bytes, base64 (`openssl rand -base64 32`). Encrypts calendar OAuth tokens at rest. */
  TOKEN_ENCRYPTION_KEY?: string;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
  isSuperAdmin: boolean;
}

export interface Membership {
  businessId: string;
  role: 'business_owner' | 'staff';
}

export type AppEnv = {
  Bindings: Env & OptionalConfig;
  Variables: {
    traceId: string;
    user: SessionUser | null;
    sessionId: string | null;
    membership: Membership;
  };
};
