-- Migration: add optional student profile identity fields (safe, additive, idempotent)
-- Do NOT run automatically. Run manually only after explicit human approval and target verification.
-- Target (when approved): 127.0.0.1:3314/thesora_db

SET @faculty_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'students'
    AND COLUMN_NAME = 'faculty'
);
SET @sql = IF(
  @faculty_exists = 0,
  'ALTER TABLE students ADD COLUMN faculty VARCHAR(150) NULL DEFAULT NULL AFTER study_program',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @cohort_year_exists = (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'students'
    AND COLUMN_NAME = 'cohort_year'
);
SET @sql = IF(
  @cohort_year_exists = 0,
  'ALTER TABLE students ADD COLUMN cohort_year SMALLINT UNSIGNED NULL DEFAULT NULL AFTER faculty',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
