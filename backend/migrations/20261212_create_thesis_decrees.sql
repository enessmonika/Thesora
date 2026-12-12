-- 20261212_create_thesis_decrees.sql
-- Pencatatan SK Penelitian dan Bimbingan (terpisah dari pengajuan/pemilihan pembimbing).

CREATE TABLE IF NOT EXISTS thesis_decrees (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  supervisor_assignment_id BIGINT UNSIGNED NOT NULL,
  sk_number VARCHAR(100) NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'belum_diproses',
  issued_at DATETIME NULL,
  processed_by_user_id BIGINT UNSIGNED NULL,
  document_path VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT uq_thesis_decrees_assignment UNIQUE (supervisor_assignment_id),
  CONSTRAINT fk_thesis_decrees_assignment FOREIGN KEY (supervisor_assignment_id) REFERENCES supervisor_assignments(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_thesis_decrees_processed_by FOREIGN KEY (processed_by_user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT chk_thesis_decrees_status CHECK (status IN ('belum_diproses','dalam_proses','diterbitkan'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_thesis_decrees_status ON thesis_decrees (status);
CREATE INDEX idx_thesis_decrees_processed_by ON thesis_decrees (processed_by_user_id);
