-- 20261212_add_reserved_quota_to_lecturer_quotas.sql
-- Reservasi kuota saat mahasiswa mengajukan pilihan pembimbing (menunggu peninjauan Kaprodi).
-- used_quota tetap untuk penugasan final. reserved_quota untuk reservasi aktif.

ALTER TABLE lecturer_quotas
  ADD COLUMN reserved_quota INT UNSIGNED NOT NULL DEFAULT 0 AFTER used_quota;

ALTER TABLE lecturer_quotas
  DROP CHECK chk_lecturer_quotas_non_negative;

ALTER TABLE lecturer_quotas
  DROP CHECK chk_lecturer_quotas_not_exceeded;

ALTER TABLE lecturer_quotas
  ADD CONSTRAINT chk_lecturer_quotas_non_negative
  CHECK (max_quota >= 0 AND used_quota >= 0 AND reserved_quota >= 0);

ALTER TABLE lecturer_quotas
  ADD CONSTRAINT chk_lecturer_quotas_not_exceeded
  CHECK (used_quota + reserved_quota <= max_quota);
