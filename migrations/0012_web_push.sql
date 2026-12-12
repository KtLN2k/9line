-- Notifications in the browser for business owners: the website and the app added to the home
-- screen (web push). One row per browser subscription; an endpoint seen on another account moves to
-- the newer one, and rows go with the user.
CREATE TABLE web_push_subscriptions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX idx_web_push_user ON web_push_subscriptions(user_id);
