-- Thesora - Tahap 2: Skema Database Awal
-- DBMS: MariaDB (XAMPP), Storage Engine: InnoDB
-- Catatan:
-- - Skrip ini dirancang aman dijalankan ulang (idempotent) untuk pembuatan skema awal.
-- - Jangan jalankan operasi destruktif (DROP DATABASE/TABLE) pada lingkungan proyek.
-- - Validasi bisnis kritis (transaksi atomik, locking, alur persetujuan) tetap ditegakkan di backend FastAPI.

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS `thesora_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `thesora_db`;

-- -----------------------------------------------------
-- Tabel: users
-- Akun aplikasi hanya untuk Mahasiswa dan Kaprodi.
-- Dosen tidak memiliki akun login.
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` VARCHAR(20) NOT NULL COMMENT 'Peran aplikasi: mahasiswa | kaprodi',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_role` (`role`),
  CONSTRAINT `chk_users_role` CHECK (`role` IN ('mahasiswa', 'kaprodi')),
  CONSTRAINT `chk_users_is_active` CHECK (`is_active` IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------
-- Tabel: students
-- Profil mahasiswa. Satu akun mahasiswa terkait ke satu profil mahasiswa.
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `students` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `student_number` VARCHAR(50) NOT NULL COMMENT 'NIM/nomor induk mahasiswa',
  `full_name` VARCHAR(150) NOT NULL,
  `study_program` VARCHAR(150) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_students_user_id` (`user_id`),
  UNIQUE KEY `uq_students_student_number` (`student_number`),
  KEY `idx_students_full_name` (`full_name`),
  CONSTRAINT `fk_students_user_id`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------
-- Tabel: lecturers
-- Data dosen pembimbing. Dosen bukan pengguna aplikasi (tidak ada akun login).
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `lecturers` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `lecturer_number` VARCHAR(50) NOT NULL COMMENT 'NIDN/NIP/nomor identitas dosen',
  `full_name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(191) NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lecturers_lecturer_number` (`lecturer_number`),
  UNIQUE KEY `uq_lecturers_email` (`email`),
  KEY `idx_lecturers_full_name` (`full_name`),
  KEY `idx_lecturers_is_active` (`is_active`),
  CONSTRAINT `chk_lecturers_is_active` CHECK (`is_active` IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------
-- Tabel: lecturer_quotas
-- Kuota bimbingan setiap dosen.
-- used_quota harus diperbarui dalam transaksi yang sama dengan penetapan pembimbing.
-- Baris kuota dapat dikunci dengan SELECT ... FOR UPDATE saat penetapan.
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `lecturer_quotas` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `lecturer_id` BIGINT UNSIGNED NOT NULL,
  `max_quota` INT UNSIGNED NOT NULL DEFAULT 0,
  `used_quota` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lecturer_quotas_lecturer_id` (`lecturer_id`),
  KEY `idx_lecturer_quotas_used_max` (`used_quota`, `max_quota`),
  CONSTRAINT `fk_lecturer_quotas_lecturer_id`
    FOREIGN KEY (`lecturer_id`) REFERENCES `lecturers` (`id`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT `chk_lecturer_quotas_non_negative` CHECK (`max_quota` >= 0 AND `used_quota` >= 0),
  CONSTRAINT `chk_lecturer_quotas_not_exceeded` CHECK (`used_quota` <= `max_quota`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------
-- Tabel: thesis_submissions
-- Pengajuan tugas akhir oleh mahasiswa.
-- Mahasiswa mengajukan judul dan informasi penelitian, bukan memilih dosen.
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `thesis_submissions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `student_id` BIGINT UNSIGNED NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `research_description` TEXT NOT NULL COMMENT 'Informasi penelitian yang diperlukan',
  `status` VARCHAR(30) NOT NULL DEFAULT 'menunggu_peninjauan',
  `submitted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `reviewed_at` DATETIME NULL,
  `reviewed_by_user_id` BIGINT UNSIGNED NULL COMMENT 'Kaprodi yang meninjau/memproses (opsional, untuk jejak audit)',
  `notes` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_thesis_submissions_student_id` (`student_id`),
  KEY `idx_thesis_submissions_status` (`status`),
  KEY `idx_thesis_submissions_submitted_at` (`submitted_at`),
  KEY `idx_thesis_submissions_reviewed_by_user_id` (`reviewed_by_user_id`),
  CONSTRAINT `fk_thesis_submissions_student_id`
    FOREIGN KEY (`student_id`) REFERENCES `students` (`id`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT `fk_thesis_submissions_reviewed_by_user_id`
    FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE
    ON DELETE SET NULL,
  CONSTRAINT `chk_thesis_submissions_status`
    CHECK (`status` IN ('menunggu_peninjauan', 'ditetapkan', 'ditolak'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------
-- Tabel: supervisor_assignments
-- Penetapan Pembimbing 1 dan Pembimbing 2 untuk satu pengajuan.
-- Aturan kritis:
-- - Satu pengajuan memiliki satu penetapan (dua pembimbing).
-- - Pembimbing 1 dan Pembimbing 2 tidak boleh dosen yang sama.
-- - Penyimpanan penetapan dan pembaruan kuota harus dalam transaksi yang sama (ditegakkan backend).
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS `supervisor_assignments` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `submission_id` BIGINT UNSIGNED NOT NULL,
  `supervisor_1_id` BIGINT UNSIGNED NOT NULL,
  `supervisor_2_id` BIGINT UNSIGNED NOT NULL,
  `assigned_by_user_id` BIGINT UNSIGNED NULL COMMENT 'Kaprodi yang menetapkan (opsional, untuk jejak audit)',
  `assigned_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_supervisor_assignments_submission_id` (`submission_id`),
  KEY `idx_supervisor_assignments_supervisor_1_id` (`supervisor_1_id`),
  KEY `idx_supervisor_assignments_supervisor_2_id` (`supervisor_2_id`),
  KEY `idx_supervisor_assignments_assigned_by_user_id` (`assigned_by_user_id`),
  CONSTRAINT `fk_supervisor_assignments_submission_id`
    FOREIGN KEY (`submission_id`) REFERENCES `thesis_submissions` (`id`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT `fk_supervisor_assignments_supervisor_1_id`
    FOREIGN KEY (`supervisor_1_id`) REFERENCES `lecturers` (`id`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT `fk_supervisor_assignments_supervisor_2_id`
    FOREIGN KEY (`supervisor_2_id`) REFERENCES `lecturers` (`id`)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT `fk_supervisor_assignments_assigned_by_user_id`
    FOREIGN KEY (`assigned_by_user_id`) REFERENCES `users` (`id`)
    ON UPDATE CASCADE
    ON DELETE SET NULL,
  CONSTRAINT `chk_supervisor_assignments_distinct_supervisors`
    CHECK (`supervisor_1_id` <> `supervisor_2_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;