-- Migration: add profile photo path to students (safe, additive, idempotent)
SET @col_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'students'
    AND COLUMN_NAME = 'profile_photo_path'
);
SET @sql = IF(
  @col_exists = 0,
  'ALTER TABLE students ADD COLUMN profile_photo_path VARCHAR(500) NULL DEFAULT NULL AFTER date_of_birth',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
