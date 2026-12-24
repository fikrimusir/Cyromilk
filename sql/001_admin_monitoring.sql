-- CryoMilk admin monitoring migration
-- Run once against the application database after taking a backup.
-- Verified against the current schema: user_progress already has UNIQUE KEY
-- uniq_user_module (user_id, module_key), so no duplicate progress rows existed.

-- 1. Add admin role and last activity tracking to users.
ALTER TABLE users
  ADD COLUMN role ENUM('student', 'admin') NOT NULL DEFAULT 'student',
  ADD COLUMN last_seen_at TIMESTAMP NULL DEFAULT NULL;

-- 2. Safety cleanup for databases created before uniq_user_module existed.
-- On the current schema this removes 0 rows because duplicates are already blocked.
DELETE p1
FROM user_progress p1
JOIN user_progress p2
  ON p1.user_id = p2.user_id
 AND p1.module_key = p2.module_key
 AND p1.id > p2.id;

-- 3. The current schema already has UNIQUE KEY uniq_user_module (user_id, module_key),
-- which makes progress writes idempotent for INSERT IGNORE. No change is needed.
-- For an older copy without that key, run this after step 2:
-- ALTER TABLE user_progress ADD UNIQUE KEY uniq_user_module (user_id, module_key);

-- 4. Help admin queries that filter and sort by student activity.
ALTER TABLE assessment_attempts
  ADD INDEX idx_attempts_user_taken (user_id, taken_at);

-- 5. Promote the first admin after registering normally on the student site:
-- UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';
