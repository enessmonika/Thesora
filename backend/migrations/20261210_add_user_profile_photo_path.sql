-- Migration: add profile photo path to user accounts (additive, idempotent)
-- Purpose: allow a Kaprodi to store a profile photo on their own `users` row.
-- Scope: ONLY adds a nullable column to `users`; does not touch
--        `students.profile_photo_path`, existing data, or other tables.
--
-- Do NOT run automatically. Run manually only after explicit human approval
-- and target verification (127.0.0.1:3314/thesora_db).

SET @col_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'profile_photo_path'
);
SET @sql = IF(
  @col_exists = 0,
  'ALTER TABLE users ADD COLUMN profile_photo_path VARCHAR(500) NULL DEFAULT NULL AFTER nip',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
