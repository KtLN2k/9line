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
  /** iOS app bundle id (e.g. il.co.nineline.app). Turns on Sign in with Apple from the iOS app and Universal Links. */
  APPLE_BUNDLE_ID?: string;
  /** Android application id and its signing certificate SHA-256 fingerprint(s), comma-separated. App Links. */
  ANDROID_PACKAGE_NAME?: string;
  ANDROID_CERT_SHA256?: string;
  /**
   * Phone notifications on iPhone: Key ID and .p8 private key of an Apple key with the Apple Push
   * Notifications service enabled. Also needs APPLE_TEAM_ID and APPLE_BUNDLE_ID.
   */
  APNS_KEY_ID?: string;
  APNS_PRIVATE_KEY?: string;
  /** Phone notifications on Android: a Firebase service account's JSON key, used only to send. */
  FCM_SERVICE_ACCOUNT?: string;
  /**
   * Notifications in the browser (web push). The VAPID key pair made by `scripts/vapid-keys.mjs`:
   * the public point and the private scalar, both base64url, and a mailto: or https: contact.
   */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  /**
   * Google AdSense on the website's public business pages only: the publisher id ("ca-pub-…") and the
   * ad unit id of the business-page slot. Public ids, set as vars. Ads still need the admin switch.
   */
  ADSENSE_CLIENT?: string;
  ADSENSE_SLOT_BUSINESS?: string;
  /** Optional ad unit for the home page; the business-page unit is used when it is not set. */
  ADSENSE_SLOT_LANDING?: string;
  /** 32 random bytes, base64 (`openssl rand -base64 32`). Encrypts calendar and Apple OAuth tokens at rest. */
  TOKEN_ENCRYPTION_KEY?: string;
  /**
   * Platform admins by email, comma-separated (a secret, so no address sits in the code). A signed-in
   * account with one of these addresses, and a verified email, is made a platform admin once, audited.
   * Removing an address does not take the role away; that is done in the admin screen or in D1.
   */
  SUPER_ADMIN_EMAILS?: string;
  /**
   * SMS codes through Twilio Verify, so a customer can see their bookings by phone number: the account
   * SID ("AC…"), its auth token, and the Verify service SID ("VA…"). All three secrets, or the
   * feature stays off and the confirmation-code lookup is the only way.
   */
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_VERIFY_SERVICE_SID?: string;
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
    /** 'native' when the request comes from the iOS/Android app (Capacitor origin); see lib/native.ts. */
    client: 'web' | 'native';
    membership: Membership;
  };
};
