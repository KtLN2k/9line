-- 0008: what the iOS and Android apps need from the server (docs/APP-PLAN.md, stage 1).
-- Forward-only. Apply to preview before production, e.g.
--   wrangler d1 migrations apply 9line-preview-db --env preview --remote

-- Apple issues separate tokens for the web Services ID and the iOS bundle ID.
CREATE TABLE apple_auth_tokens (
  id                TEXT PRIMARY KEY,
  auth_account_id   TEXT NOT NULL REFERENCES auth_accounts(id) ON DELETE CASCADE,
  client_id         TEXT NOT NULL,
  refresh_token_enc TEXT NOT NULL,
  UNIQUE (auth_account_id, client_id)
);

-- Account deletion copies only the encrypted token and its client to this queue.
-- No user or business foreign key: retries must survive account deletion.
CREATE TABLE apple_revocations (
  id                TEXT PRIMARY KEY,
  client_id         TEXT NOT NULL,
  refresh_token_enc TEXT NOT NULL,
  attempts          INTEGER NOT NULL DEFAULT 0,
  next_attempt_at   INTEGER NOT NULL,
  expires_at        INTEGER NOT NULL
);
CREATE INDEX idx_apple_revocations_due ON apple_revocations(next_attempt_at);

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
