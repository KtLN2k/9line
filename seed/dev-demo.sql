-- DEV / PREVIEW ONLY. Demo data, clearly marked is_demo = 1 and shown with a "דמו" banner.
-- Never run against production. Idempotent: deletes previous demo rows first.
DELETE FROM businesses WHERE id IN ('demo-biz-1', 'demo-biz-draft');

INSERT INTO businesses (id, slug, name, category, timezone, status, is_demo, booking_enabled, published_at, created_at, updated_at)
VALUES
  ('demo-biz-1', 'demo-barber', 'מספרת הדוגמה', 'barber', 'Asia/Jerusalem', 'published', 1, 0, 1765238400000, 1765238400000, 1765238400000),
  ('demo-biz-draft', 'demo-draft', 'עסק בטיוטה', 'nails', 'Asia/Jerusalem', 'draft', 1, 0, NULL, 1765238400000, 1765238400000);

INSERT INTO business_profiles (business_id, description, address, city, phone, instagram, website, updated_at)
VALUES
  ('demo-biz-1',
   'עמוד לדוגמה שמראה איך נראה עמוד עסקי ב־9line. תספורות, עיצוב זקן וטיפוח לגברים, בתיאום מראש.',
   'רחוב הדוגמה 9', 'תל אביב–יפו', NULL, NULL, NULL, 1765238400000),
  ('demo-biz-draft', 'טיוטה שאינה אמורה להופיע בציבור.', NULL, NULL, NULL, NULL, NULL, 1765238400000);

INSERT INTO services (id, business_id, name, description, duration_minutes, buffer_before_minutes, buffer_after_minutes, price_agorot, price_is_from, sort_order, is_active, archived_at, created_at, updated_at)
VALUES
  ('demo-svc-1', 'demo-biz-1', 'תספורת גבר', 'כולל חפיפה ועיצוב.', 45, 0, 5, 9000, 0, 1, 1, NULL, 1765238400000, 1765238400000),
  ('demo-svc-2', 'demo-biz-1', 'עיצוב זקן', NULL, 20, 0, 5, 5000, 0, 2, 1, NULL, 1765238400000, 1765238400000),
  ('demo-svc-3', 'demo-biz-1', 'תספורת וזקן', 'החבילה המלאה.', 60, 0, 5, 12000, 0, 3, 1, NULL, 1765238400000, 1765238400000),
  ('demo-svc-4', 'demo-biz-1', 'צבע לשיער', 'המחיר תלוי באורך השיער.', 90, 0, 10, 18000, 1, 4, 1, NULL, 1765238400000, 1765238400000),
  ('demo-svc-archived', 'demo-biz-1', 'שירות שהוסר', NULL, 30, 0, 0, 1000, 0, 5, 1, 1765238400000, 1765238400000, 1765238400000),
  ('demo-svc-inactive', 'demo-biz-1', 'שירות מושהה', NULL, 30, 0, 0, 1000, 0, 6, 0, NULL, 1765238400000, 1765238400000);

INSERT INTO staff (id, business_id, user_id, display_name, sort_order, created_at, updated_at)
VALUES ('demo-staff-1', 'demo-biz-1', NULL, 'אבי', 1, 1765238400000, 1765238400000);

INSERT INTO staff_services (business_id, staff_id, service_id) VALUES
  ('demo-biz-1', 'demo-staff-1', 'demo-svc-1'),
  ('demo-biz-1', 'demo-staff-1', 'demo-svc-2'),
  ('demo-biz-1', 'demo-staff-1', 'demo-svc-3'),
  ('demo-biz-1', 'demo-staff-1', 'demo-svc-4');

-- Business hours: Sun–Thu 09:00–13:00 + 14:00–19:00 (lunch break), Fri 08:00–14:00, Sat closed.
INSERT INTO weekly_hours (id, business_id, staff_id, weekday, start_minute, end_minute) VALUES
  ('demo-h-0a', 'demo-biz-1', NULL, 0, 540, 780), ('demo-h-0b', 'demo-biz-1', NULL, 0, 840, 1140),
  ('demo-h-1a', 'demo-biz-1', NULL, 1, 540, 780), ('demo-h-1b', 'demo-biz-1', NULL, 1, 840, 1140),
  ('demo-h-2a', 'demo-biz-1', NULL, 2, 540, 780), ('demo-h-2b', 'demo-biz-1', NULL, 2, 840, 1140),
  ('demo-h-3a', 'demo-biz-1', NULL, 3, 540, 780), ('demo-h-3b', 'demo-biz-1', NULL, 3, 840, 1140),
  ('demo-h-4a', 'demo-biz-1', NULL, 4, 540, 780), ('demo-h-4b', 'demo-biz-1', NULL, 4, 840, 1140),
  ('demo-h-5',  'demo-biz-1', NULL, 5, 480, 840);
