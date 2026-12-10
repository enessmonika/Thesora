-- Migration: add optional lecturer academic identity fields (safe, additive, idempotent)
-- Only `lecturers`; no existing lecturer/quota data is changed.
-- Target (when approved): 127.0.0.1:3314/thesora_db

SET @faculty_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'lecturers'
    AND COLUMN_NAME = 'faculty'
);
SET @sql = IF(
  @faculty_exists = 0,
  'ALTER TABLE lecturers ADD COLUMN faculty VARCHAR(150) NULL DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @study_program_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'lecturers'
    AND COLUMN_NAME = 'study_program'
);
SET @sql = IF(
  @study_program_exists = 0,
  'ALTER TABLE lecturers ADD COLUMN study_program VARCHAR(150) NULL DEFAULT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
