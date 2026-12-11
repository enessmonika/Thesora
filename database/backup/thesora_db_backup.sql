-- MariaDB dump 10.19  Distrib 10.4.32-MariaDB, for Win64 (AMD64)
--
-- Host: 127.0.0.1    Database: thesora_db
-- ------------------------------------------------------
-- Server version	10.4.32-MariaDB

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Current Database: `thesora_db`
--

CREATE DATABASE /*!32312 IF NOT EXISTS*/ `thesora_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci */;

USE `thesora_db`;

--
-- Table structure for table `academic_card_images`
--

DROP TABLE IF EXISTS `academic_card_images`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `academic_card_images` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `card_key` varchar(32) NOT NULL,
  `image_path` varchar(500) NOT NULL,
  `original_filename` varchar(255) NOT NULL,
  `mime_type` varchar(100) NOT NULL,
  `file_size` int(11) NOT NULL,
  `uploaded_by` bigint(20) unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_academic_card_images_card_key` (`card_key`),
  KEY `idx_academic_card_images_uploaded_by` (`uploaded_by`),
  CONSTRAINT `fk_academic_card_images_uploaded_by` FOREIGN KEY (`uploaded_by`) REFERENCES `users` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `chk_academic_card_images_card_key` CHECK (`card_key` in ('submission','thesis','supervisor','progress'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `academic_card_images`
--

LOCK TABLES `academic_card_images` WRITE;
/*!40000 ALTER TABLE `academic_card_images` DISABLE KEYS */;
/*!40000 ALTER TABLE `academic_card_images` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `lecturer_quotas`
--

DROP TABLE IF EXISTS `lecturer_quotas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `lecturer_quotas` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `lecturer_id` bigint(20) unsigned NOT NULL,
  `max_quota` int(10) unsigned NOT NULL DEFAULT 0,
  `used_quota` int(10) unsigned NOT NULL DEFAULT 0,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lecturer_quotas_lecturer_id` (`lecturer_id`),
  KEY `idx_lecturer_quotas_used_max` (`used_quota`,`max_quota`),
  CONSTRAINT `fk_lecturer_quotas_lecturer_id` FOREIGN KEY (`lecturer_id`) REFERENCES `lecturers` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `chk_lecturer_quotas_non_negative` CHECK (`max_quota` >= 0 and `used_quota` >= 0),
  CONSTRAINT `chk_lecturer_quotas_not_exceeded` CHECK (`used_quota` <= `max_quota`)
) ENGINE=InnoDB AUTO_INCREMENT=14 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `lecturer_quotas`
--

LOCK TABLES `lecturer_quotas` WRITE;
/*!40000 ALTER TABLE `lecturer_quotas` DISABLE KEYS */;
INSERT INTO `lecturer_quotas` VALUES (4,4,5,0,'2026-12-11 21:14:26'),(5,5,5,0,'2026-12-11 21:14:26'),(6,6,5,0,'2026-12-11 21:14:26'),(7,7,5,0,'2026-12-11 21:14:26');
/*!40000 ALTER TABLE `lecturer_quotas` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `lecturers`
--

DROP TABLE IF EXISTS `lecturers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `lecturers` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `lecturer_number` varchar(50) NOT NULL COMMENT 'NIDN/NIP/nomor identitas dosen',
  `full_name` varchar(150) NOT NULL,
  `email` varchar(191) DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `faculty` varchar(150) DEFAULT NULL,
  `study_program` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lecturers_lecturer_number` (`lecturer_number`),
  UNIQUE KEY `uq_lecturers_email` (`email`),
  KEY `idx_lecturers_full_name` (`full_name`),
  KEY `idx_lecturers_is_active` (`is_active`),
  CONSTRAINT `chk_lecturers_is_active` CHECK (`is_active` in (0,1))
) ENGINE=InnoDB AUTO_INCREMENT=14 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `lecturers`
--

LOCK TABLES `lecturers` WRITE;
/*!40000 ALTER TABLE `lecturers` DISABLE KEYS */;
INSERT INTO `lecturers` VALUES (4,'197809152006041012','Dr. H. Nurdin, S.Sos., M.Si.','nurdin.sos@example.com',1,'2026-12-11 21:14:26','2026-12-11 21:14:26','Ilmu Sosial dan Ilmu Politik','Administrasi Publik'),(5,'198203122008012015','Dra. Siti Rahmawati, M.Pd.','siti.rahmawati@example.com',1,'2026-12-11 21:14:26','2026-12-11 21:14:26','Keguruan dan Ilmu Pendidikan','Pendidikan Bahasa Indonesia'),(6,'198611202014041003','Ir. Andi Pratama, M.Kom.','andi.pratama@example.com',1,'2026-12-11 21:14:26','2026-12-11 21:14:26','Teknik','Sistem Informasi'),(7,'197705082005012009','Dr. Maya Lestari, S.E., M.M.','maya.lestari@example.com',1,'2026-12-11 21:14:26','2026-12-11 21:14:26','Ekonomi dan Bisnis','Manajemen');
/*!40000 ALTER TABLE `lecturers` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `notification_recipients`
--

DROP TABLE IF EXISTS `notification_recipients`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `notification_recipients` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `notification_id` bigint(20) unsigned NOT NULL,
  `recipient_user_id` bigint(20) unsigned NOT NULL,
  `read_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_notification_recipient` (`notification_id`,`recipient_user_id`),
  KEY `idx_notification_recipients_user_read_created` (`recipient_user_id`,`read_at`,`created_at`),
  KEY `idx_notification_recipients_notification` (`notification_id`),
  CONSTRAINT `fk_notification_recipients_notification` FOREIGN KEY (`notification_id`) REFERENCES `notifications` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_notification_recipients_recipient_user` FOREIGN KEY (`recipient_user_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `notification_recipients`
--

LOCK TABLES `notification_recipients` WRITE;
/*!40000 ALTER TABLE `notification_recipients` DISABLE KEYS */;
/*!40000 ALTER TABLE `notification_recipients` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `notifications`
--

DROP TABLE IF EXISTS `notifications`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `notifications` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `sender_user_id` bigint(20) unsigned NOT NULL,
  `title` varchar(200) NOT NULL,
  `body` text NOT NULL,
  `target_type` varchar(30) NOT NULL,
  `event_type` varchar(50) DEFAULT NULL,
  `event_key` varchar(191) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_notifications_event_key` (`event_key`),
  KEY `idx_notifications_sender_created` (`sender_user_id`,`created_at`),
  KEY `idx_notifications_created` (`created_at`),
  CONSTRAINT `fk_notifications_sender_user` FOREIGN KEY (`sender_user_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `chk_notifications_target_type` CHECK (`target_type` in ('all_students','selected_students','system_event'))
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `notifications`
--

LOCK TABLES `notifications` WRITE;
/*!40000 ALTER TABLE `notifications` DISABLE KEYS */;
/*!40000 ALTER TABLE `notifications` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `students`
--

DROP TABLE IF EXISTS `students`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `students` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) unsigned NOT NULL,
  `student_number` varchar(50) NOT NULL COMMENT 'NIM/nomor induk mahasiswa',
  `full_name` varchar(150) NOT NULL,
  `study_program` varchar(150) DEFAULT NULL,
  `faculty` varchar(150) DEFAULT NULL,
  `cohort_year` smallint(5) unsigned DEFAULT NULL,
  `date_of_birth` date DEFAULT NULL COMMENT 'Tanggal lahir mahasiswa; digunakan untuk provisioning password awal (DDMMYYYY) bila tersedia',
  `profile_photo_path` varchar(500) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_students_user_id` (`user_id`),
  UNIQUE KEY `uq_students_student_number` (`student_number`),
  KEY `idx_students_full_name` (`full_name`),
  CONSTRAINT `fk_students_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=30 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `students`
--

LOCK TABLES `students` WRITE;
/*!40000 ALTER TABLE `students` DISABLE KEYS */;
INSERT INTO `students` VALUES (1,2,'MHS2026001','Mahasiswa Satu','Informatika',NULL,NULL,NULL,NULL,'2026-12-02 00:23:55','2026-12-02 00:23:55'),(3,5,'2023001001','Aditya Pratama','Sistem Informasi','Fakultas Teknik',2023,'2005-02-14',NULL,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(4,6,'2023001002','Nadia Putri Lestari','Sistem Informasi','Fakultas Teknik',2023,'2005-07-21',NULL,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(5,7,'2023001003','Muhammad Rizky Ramadhan','Sistem Informasi','Fakultas Teknik',2023,'2004-11-09',NULL,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(6,8,'2023001004','Salsabila Aulia','Sistem Informasi','Fakultas Teknik',2023,'2005-04-18',NULL,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(7,9,'2023001005','Fajar Maulana','Sistem Informasi','Fakultas Teknik',2023,'2004-08-30',NULL,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(8,10,'2024001001','Dewi Anggraini','Sistem Informasi','Fakultas Teknik',2024,'2006-01-12',NULL,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(9,11,'2024001002','Rafi Alfarizi','Sistem Informasi','Fakultas Teknik',2024,'2005-09-25',NULL,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(10,12,'2024001003','Intan Permata Sari','Sistem Informasi','Fakultas Teknik',2024,'2006-03-07',NULL,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(11,13,'2024001004','Andika Saputra','Sistem Informasi','Fakultas Teknik',2024,'2005-12-16',NULL,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(13,15,'2022001002','Citra Maharani','Sistem Informasi','Fakultas Teknik',2022,'2004-10-23',NULL,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(14,16,'2022001003','Dimas Kurniawan','Sistem Informasi','Fakultas Teknik',2022,'2003-12-04',NULL,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(15,17,'2022001004','Ayu Sekar Wulandari','Sistem Informasi','Fakultas Teknik',2022,'2004-02-28',NULL,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(16,18,'2022001005','Farhan Akbar','Sistem Informasi','Fakultas Teknik',2022,'2003-07-19',NULL,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(17,19,'2025001001','Rania Khairunnisa','Sistem Informasi','Fakultas Teknik',2025,'2007-01-31',NULL,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(18,20,'2025001002','Bagas Dwi Prakoso','Sistem Informasi','Fakultas Teknik',2025,'2006-09-13',NULL,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(19,21,'2025001003','Laila Zahra','Sistem Informasi','Fakultas Teknik',2025,'2007-05-26',NULL,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(20,22,'2025001004','Rendra Wijaya','Sistem Informasi','Fakultas Teknik',2025,'2006-11-08',NULL,'2026-12-11 21:13:59','2026-12-11 21:13:59'),(21,23,'2025001005','Putri Amelia','Sistem Informasi','Fakultas Teknik',2025,'2007-03-17',NULL,'2026-12-11 21:13:59','2026-12-11 21:13:59');
/*!40000 ALTER TABLE `students` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `supervisor_assignments`
--

DROP TABLE IF EXISTS `supervisor_assignments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `supervisor_assignments` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `submission_id` bigint(20) unsigned NOT NULL,
  `supervisor_1_id` bigint(20) unsigned NOT NULL,
  `supervisor_2_id` bigint(20) unsigned NOT NULL,
  `assigned_by_user_id` bigint(20) unsigned DEFAULT NULL COMMENT 'Kaprodi yang menetapkan (opsional, untuk jejak audit)',
  `assigned_at` datetime NOT NULL DEFAULT current_timestamp(),
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_supervisor_assignments_submission_id` (`submission_id`),
  KEY `idx_supervisor_assignments_supervisor_1_id` (`supervisor_1_id`),
  KEY `idx_supervisor_assignments_supervisor_2_id` (`supervisor_2_id`),
  KEY `idx_supervisor_assignments_assigned_by_user_id` (`assigned_by_user_id`),
  CONSTRAINT `fk_supervisor_assignments_assigned_by_user_id` FOREIGN KEY (`assigned_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_supervisor_assignments_submission_id` FOREIGN KEY (`submission_id`) REFERENCES `thesis_submissions` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_supervisor_assignments_supervisor_1_id` FOREIGN KEY (`supervisor_1_id`) REFERENCES `lecturers` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_supervisor_assignments_supervisor_2_id` FOREIGN KEY (`supervisor_2_id`) REFERENCES `lecturers` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `chk_supervisor_assignments_distinct_supervisors` CHECK (`supervisor_1_id` <> `supervisor_2_id`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `supervisor_assignments`
--

LOCK TABLES `supervisor_assignments` WRITE;
/*!40000 ALTER TABLE `supervisor_assignments` DISABLE KEYS */;
/*!40000 ALTER TABLE `supervisor_assignments` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `thesis_submissions`
--

DROP TABLE IF EXISTS `thesis_submissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `thesis_submissions` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `student_id` bigint(20) unsigned NOT NULL,
  `title` varchar(255) NOT NULL,
  `research_description` text NOT NULL COMMENT 'Informasi penelitian yang diperlukan',
  `status` varchar(30) NOT NULL DEFAULT 'menunggu_peninjauan',
  `submitted_at` datetime NOT NULL DEFAULT current_timestamp(),
  `reviewed_at` datetime DEFAULT NULL,
  `reviewed_by_user_id` bigint(20) unsigned DEFAULT NULL COMMENT 'Kaprodi yang meninjau/memproses (opsional, untuk jejak audit)',
  `notes` text DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_thesis_submissions_student_id` (`student_id`),
  KEY `idx_thesis_submissions_status` (`status`),
  KEY `idx_thesis_submissions_submitted_at` (`submitted_at`),
  KEY `idx_thesis_submissions_reviewed_by_user_id` (`reviewed_by_user_id`),
  CONSTRAINT `fk_thesis_submissions_reviewed_by_user_id` FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_thesis_submissions_student_id` FOREIGN KEY (`student_id`) REFERENCES `students` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `chk_thesis_submissions_status` CHECK (`status` in ('menunggu_peninjauan','ditetapkan','ditolak'))
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `thesis_submissions`
--

LOCK TABLES `thesis_submissions` WRITE;
/*!40000 ALTER TABLE `thesis_submissions` DISABLE KEYS */;
INSERT INTO `thesis_submissions` VALUES (1,1,'Sistem Simulasi Pengelolaan Tugas Akhir','Penelitian simulasi tentang alur pengajuan tugas akhir dan penetapan pembimbing.','menunggu_peninjauan','2026-12-02 00:23:55',NULL,NULL,NULL,'2026-12-02 00:23:55','2026-12-02 00:23:55');
/*!40000 ALTER TABLE `thesis_submissions` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `users` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(150) NOT NULL,
  `email` varchar(191) NOT NULL,
  `nip` varchar(50) DEFAULT NULL,
  `profile_photo_path` varchar(500) DEFAULT NULL,
  `password_hash` varchar(255) NOT NULL,
  `role` varchar(20) NOT NULL COMMENT 'Peran aplikasi: mahasiswa | kaprodi',
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `must_change_password` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'Wajib ganti password pada login berikutnya (khusus alur password awal)',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  UNIQUE KEY `uq_users_nip` (`nip`),
  KEY `idx_users_role` (`role`),
  CONSTRAINT `chk_users_role` CHECK (`role` in ('mahasiswa','kaprodi')),
  CONSTRAINT `chk_users_is_active` CHECK (`is_active` in (0,1)),
  CONSTRAINT `chk_users_must_change_password` CHECK (`must_change_password` in (0,1))
) ENGINE=InnoDB AUTO_INCREMENT=33 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `users`
--

LOCK TABLES `users` WRITE;
/*!40000 ALTER TABLE `users` DISABLE KEYS */;
INSERT INTO `users` VALUES (1,'Kaprodi Simulasi','kaprodi.simulasi@thesora.local',NULL,NULL,'$2b$12$REPLACE_WITH_BCRYPT_HASH_KAPRODI','kaprodi',1,0,'2026-12-02 00:23:55','2026-12-02 00:23:55'),(2,'Mahasiswa Satu','mhs1.simulasi@thesora.local',NULL,NULL,'$2b$12$REPLACE_WITH_BCRYPT_HASH_MHS1','mahasiswa',1,0,'2026-12-02 00:23:55','2026-12-02 00:23:55'),(4,'Dr. Mukran S.M.,M.M','muk@gmail.com','198501012026011001','storage/profile_photos/4/profile-1fd314c8937849fdbbee179fac0f7e55.png','$argon2id$v=19$m=65536,t=3,p=4$0ulYiZX5N3r6n7/0RsdprQ$mOW2itgCrZixwi4E09SxBkUg3LO5x50qqA7xnImSff0','kaprodi',1,1,'2026-12-11 20:20:28','2026-12-12 01:04:08'),(5,'Aditya Pratama','aditya.pratama01@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$TF8RT4xAE5WXepg9BuQReQ$IN2VborW12xNqyNpZ5fEcefmPdYCIpyvchfNFHt2xcY','mahasiswa',1,1,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(6,'Nadia Putri Lestari','nadia.lestari02@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$T1E43USp6rFHRhLx6TQikw$yYVedrUrs97fNX/IqkS91FONzVvlMH7g+LKuQItmbKk','mahasiswa',1,1,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(7,'Muhammad Rizky Ramadhan','rizky.ramadhan03@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$Hl13F3Ltap8Gb0011sIW4g$2fUcvhTsVcC69PZ//3PMS+apES/tPzL4SF8cVt5Pkto','mahasiswa',1,1,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(8,'Salsabila Aulia','salsabila.aulia04@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$GG1XX+fBYQEVHrfuR+359g$lf3zyOx4PDSICpbAlUHpcxi/MsnRCM22DZ6SwiMuau4','mahasiswa',1,1,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(9,'Fajar Maulana','fajar.maulana05@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$nkMwpgQTYvsX0fZ8W7I9CQ$JcouLVwZWg37bDgiYm76ToflmCsgyuJWDpb7R68+EAA','mahasiswa',1,1,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(10,'Dewi Anggraini','dewi.anggraini06@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$+/A9Jv5+ldzlyPimiXPqpw$GzYqarCtObQieOGdOpSXbv5mT3D0seeKS17LlMEt0ls','mahasiswa',1,1,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(11,'Rafi Alfarizi','rafi.alfarizi07@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$iDNZcCvBFYwlVdkkzcRfOw$2HCX+yev94bwDky8nI6MyhyHpTBNcJuBTKyk9uMCUIs','mahasiswa',1,1,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(12,'Intan Permata Sari','intan.permata08@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$2e316ZDk+eelX6AAhcZecA$9WLdTu3RzpK7QsYc5jwhQYCwZ8mO4Lyqa+7tDhPSRb4','mahasiswa',1,1,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(13,'Andika Saputra','andika.saputra09@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$jlx0f+0/kqGWNgZX0Ob3jA$M48f6pjJ2H39Ykk5xCTbXRwO6qorEVdBLkY3L0402AY','mahasiswa',1,1,'2026-12-11 21:13:57','2026-12-11 21:13:57'),(15,'Citra Maharani','citra.maharani12@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$8h58BXMWVMTN4fu/BDg2Tg$YT4yoCc2RMtAvD9fOH9w5r7001kLrviq+R8Psg+4ypI','mahasiswa',1,1,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(16,'Dimas Kurniawan','dimas.kurniawan13@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$zbm1t24eF+fm+3X8IcqvDA$y8RRtMGuxftU/CSFuS9Nsjf8z4e6xa6mIhpYGduCbpQ','mahasiswa',1,1,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(17,'Ayu Sekar Wulandari','ayu.wulandari14@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$cR9q2iJKqmGVydFThbAW1w$JOqL+kmZQTXk9A+20rht6FxNSHxfzWcIA+4dGgOZMAk','mahasiswa',1,1,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(18,'Farhan Akbar','farhan.akbar15@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$KfirTOO2EsOej9du3O6ljw$CYeTjhhihSlbdIL5sgfcvJkgQzJ6++4rp0B/mPwwWC0','mahasiswa',1,1,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(19,'Rania Khairunnisa','rania.khairunnisa16@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$6IrVF6qBUhA7nWp/HdMGrQ$ZY+dHtwKaOhQxrc7jAMuEyKNQnug7ic9yB8GyJ2TNQQ','mahasiswa',1,1,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(20,'Bagas Dwi Prakoso','bagas.prakoso17@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$y8rO4gI0KZPCpUWMjOtzVw$u58EgrkaXxqAKdd6ro8MtA+6ucJnG5dMccU9jgJBTG8','mahasiswa',1,1,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(21,'Laila Zahra','laila.zahra18@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$fJBgWuGKILqyGVZeuTDV4w$YC5br/PFIcXrTzzB4Ek1ZrewUIUXMHoRrfPrEKK+uUE','mahasiswa',1,1,'2026-12-11 21:13:58','2026-12-11 21:13:58'),(22,'Rendra Wijaya','rendra.wijaya19@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$nhjIs77tzpiSPEifA6q4zQ$869jWRC/nsCBK2a3DuNSnOj4o0Sm4e2I8AaS6lJjNSs','mahasiswa',1,1,'2026-12-11 21:13:59','2026-12-11 21:13:59'),(23,'Putri Amelia','putri.amelia20@example.com',NULL,NULL,'$argon2id$v=19$m=65536,t=3,p=4$M9qkvH0Rw1fT/OWt6oQk1A$yZrEHnELGcBBuEDbG7+kh06b9CLZOh1dRbcVXp6NMVs','mahasiswa',1,1,'2026-12-11 21:13:59','2026-12-11 21:13:59');
/*!40000 ALTER TABLE `users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping events for database 'thesora_db'
--

--
-- Dumping routines for database 'thesora_db'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-12  1:19:08
