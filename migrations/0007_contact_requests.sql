CREATE TABLE contact_requests (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL CHECK (topic IN ('technical','accessibility','privacy','report','other')),
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);

CREATE INDEX contact_requests_resolution ON contact_requests(resolved_at, created_at);
