-- 20261212_create_supervisor_selection_requests.sql
-- Tabel permintaan pilihan pembimbing oleh mahasiswa (menunggu peninjauan Kaprodi).
-- Terpisah dari supervisor_assignments (penugasan final).

CREATE TABLE IF NOT EXISTS supervisor_selection_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  submission_id BIGINT UNSIGNED NOT NULL,
  student_id BIGINT UNSIGNED NOT NULL,
  supervisor_1_id BIGINT UNSIGNED NOT NULL,
  supervisor_2_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'menunggu_peninjauan',
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME NULL,
  reviewed_by_user_id BIGINT UNSIGNED NULL,
  review_notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_ssr_submission FOREIGN KEY (submission_id) REFERENCES thesis_submissions(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ssr_student FOREIGN KEY (student_id) REFERENCES students(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ssr_supervisor_1 FOREIGN KEY (supervisor_1_id) REFERENCES lecturers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ssr_supervisor_2 FOREIGN KEY (supervisor_2_id) REFERENCES lecturers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ssr_reviewed_by FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT chk_ssr_distinct_supervisors CHECK (supervisor_1_id <> supervisor_2_id),
  CONSTRAINT chk_ssr_status CHECK (status IN ('menunggu_peninjauan','disetujui','perlu_perbaikan'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_ssr_submission_status ON supervisor_selection_requests (submission_id, status);
CREATE INDEX idx_ssr_student_status ON supervisor_selection_requests (student_id, status);
CREATE INDEX idx_ssr_supervisor_1 ON supervisor_selection_requests (supervisor_1_id);
CREATE INDEX idx_ssr_supervisor_2 ON supervisor_selection_requests (supervisor_2_id);
CREATE INDEX idx_ssr_requested_at ON supervisor_selection_requests (requested_at);
