-- Browser-bound SMS challenges and short-lived sessions. Only hashes of browser tokens are stored.
CREATE TABLE customer_phone_access (
  token_hash TEXT PRIMARY KEY,
  phone_e164 TEXT NOT NULL,
  verification_sid TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_customer_phone_access_expiry ON customer_phone_access(expires_at);

ALTER TABLE booking_tokens ADD COLUMN phone_access_hash TEXT
  REFERENCES customer_phone_access(token_hash) ON DELETE CASCADE;
CREATE INDEX idx_booking_tokens_phone_access ON booking_tokens(phone_access_hash)
  WHERE phone_access_hash IS NOT NULL;
CREATE INDEX idx_customers_phone ON customers(phone_e164) WHERE phone_e164 IS NOT NULL;
