-- Thesora - Seed Data Simulasi (Tugas 5)
-- HANYA DATA SIMULASI. Jangan gunakan data nyata mahasiswa/dosen.
-- Catatan:
-- - Password hash di bawah adalah placeholder contoh format bcrypt; autentikasi nyata akan ditangani backend.
-- - Seed ini dibuat idempotent sederhana dengan INSERT ... ON DUPLICATE KEY UPDATE pada key unik.

SET NAMES utf8mb4;
USE `thesora_db`;

-- Users (1 Kaprodi, 2 Mahasiswa)
INSERT INTO `users` (`id`, `name`, `email`, `password_hash`, `role`, `is_active`)
VALUES
  (1, 'Kaprodi Simulasi', 'kaprodi.simulasi@thesora.local', '$2b$12$REPLACE_WITH_BCRYPT_HASH_KAPRODI', 'kaprodi', 1),
  (2, 'Mahasiswa Satu', 'mhs1.simulasi@thesora.local', '$2b$12$REPLACE_WITH_BCRYPT_HASH_MHS1', 'mahasiswa', 1),
  (3, 'Mahasiswa Dua', 'mhs2.simulasi@thesora.local', '$2b$12$REPLACE_WITH_BCRYPT_HASH_MHS2', 'mahasiswa', 1)
ON DUPLICATE KEY UPDATE
  `name` = VALUES(`name`),
  `role` = VALUES(`role`),
  `is_active` = VALUES(`is_active`),
  `updated_at` = CURRENT_TIMESTAMP;

-- Students
INSERT INTO `students` (`id`, `user_id`, `student_number`, `full_name`, `study_program`)
VALUES
  (1, 2, 'MHS2026001', 'Mahasiswa Satu', 'Informatika'),
  (2, 3, 'MHS2026002', 'Mahasiswa Dua', 'Informatika')
ON DUPLICATE KEY UPDATE
  `full_name` = VALUES(`full_name`),
  `study_program` = VALUES(`study_program`),
  `updated_at` = CURRENT_TIMESTAMP;

-- Lecturers (tanpa akun login)
INSERT INTO `lecturers` (`id`, `lecturer_number`, `full_name`, `email`, `is_active`)
VALUES
  (1, 'DSN2026001', 'Dosen Simulasi A', 'dosen.a@thesora.local', 1),
  (2, 'DSN2026002', 'Dosen Simulasi B', 'dosen.b@thesora.local', 1),
  (3, 'DSN2026003', 'Dosen Simulasi C', 'dosen.c@thesora.local', 1)
ON DUPLICATE KEY UPDATE
  `full_name` = VALUES(`full_name`),
  `email` = VALUES(`email`),
  `is_active` = VALUES(`is_active`),
  `updated_at` = CURRENT_TIMESTAMP;

-- Lecturer quotas
INSERT INTO `lecturer_quotas` (`id`, `lecturer_id`, `max_quota`, `used_quota`)
VALUES
  (1, 1, 5, 4),
  (2, 2, 6, 5),
  (3, 3, 5, 0)
ON DUPLICATE KEY UPDATE
  `max_quota` = VALUES(`max_quota`),
  `used_quota` = VALUES(`used_quota`),
  `updated_at` = CURRENT_TIMESTAMP;

-- Thesis submissions (contoh pengajuan simulasi)
INSERT INTO `thesis_submissions` (`id`, `student_id`, `title`, `research_description`, `status`, `submitted_at`, `reviewed_at`, `reviewed_by_user_id`, `notes`)
VALUES
  (1, 1, 'Sistem Simulasi Pengelolaan Tugas Akhir', 'Penelitian simulasi tentang alur pengajuan tugas akhir dan penetapan pembimbing.', 'menunggu_peninjauan', CURRENT_TIMESTAMP, NULL, NULL, NULL)
ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `research_description` = VALUES(`research_description`),
  `status` = VALUES(`status`),
  `notes` = VALUES(`notes`),
  `updated_at` = CURRENT_TIMESTAMP;