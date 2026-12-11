-- 0008: what the iOS and Android apps need from the server (docs/APP-PLAN.md, stage 1).
-- Forward-only. Apply to preview before production, e.g.
--   wrangler d1 migrations apply 9line-preview-db --env preview --remote

-- Sign in with Apple: which client_id a provider token belongs to (the web Services ID or the iOS
-- bundle id). Apple's refresh token is kept in the existing refresh_token_enc (AES-GCM, only when
-- TOKEN_ENCRYPTION_KEY is set) so that deleting the account can revoke it, as Apple requires.
ALTER TABLE auth_accounts ADD COLUMN client_id TEXT;

-- Devices that receive push notifications (sending comes in stage 4). One row per device token;
-- a token that moves to another account is reassigned, and rows go with the user.
CREATE TABLE push_devices (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform    TEXT NOT NULL CHECK (platform IN ('ios','android')),
  token       TEXT NOT NULL UNIQUE,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_push_devices_user ON push_devices(user_id);
