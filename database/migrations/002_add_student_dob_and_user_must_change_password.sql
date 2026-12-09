-- Thesora - Migration 002: Tambah date_of_birth (students) dan must_change_password (users)
-- DBMS: MariaDB 10.4.32 (XAMPP), Storage Engine: InnoDB
--
-- Tujuan:
-- 1) Menambah students.date_of_birth DATE NULL.
-- 2) Menambah users.must_change_password TINYINT(1) NOT NULL DEFAULT 0.
-- 3) Menambah CHECK constraint chk_users_must_change_password (nilai 0/1).
--
-- Ketentuan keamanan:
-- - Tidak mengubah migration 001.
-- - Tidak menghapus/mengubah data existing.
-- - Tidak mengisi tanggal lahir fiktif.
-- - Tidak membuat password awal.
-- - Tidak mengubah UNIQUE constraint NIM, FK, atau relasi existing.
-- - Periksa information_schema sebelum menambah constraint untuk menghindari duplikasi.

SET NAMES utf8mb4;
USE `thesora_db`;

-- -----------------------------------------------------
-- 1) students.date_of_birth
-- -----------------------------------------------------
-- Kolom nullable; tidak ada backfill nilai fiktif.
ALTER TABLE `students`
  ADD COLUMN IF NOT EXISTS `date_of_birth` DATE NULL
    COMMENT 'Tanggal lahir mahasiswa; digunakan untuk provisioning password awal (DDMMYYYY) bila tersedia'
    AFTER `study_program`;

-- -----------------------------------------------------
-- 2) users.must_change_password
-- -----------------------------------------------------
-- Default 0 agar tidak memaksa perubahan perilaku data existing.
ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `must_change_password` TINYINT(1) NOT NULL DEFAULT 0
    COMMENT 'Wajib ganti password pada login berikutnya (khusus alur password awal)'
    AFTER `is_active`;

-- -----------------------------------------------------
-- 3) CHECK constraint chk_users_must_change_password
-- -----------------------------------------------------
-- Cek information_schema terlebih dahulu untuk mencegah duplikasi constraint.
SET @chk_exists := (
  SELECT COUNT(*)
  FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND CONSTRAINT_NAME = 'chk_users_must_change_password'
    AND CONSTRAINT_TYPE = 'CHECK'
);

SET @ddl_add_chk := IF(
  @chk_exists = 0,
  'ALTER TABLE `users` ADD CONSTRAINT `chk_users_must_change_password` CHECK (`must_change_password` IN (0, 1))',
  'SELECT ''SKIP: chk_users_must_change_password already exists'' AS migration_message'
);

PREPARE stmt_add_chk FROM @ddl_add_chk;
EXECUTE stmt_add_chk;
DEALLOCATE PREPARE stmt_add_chk;
