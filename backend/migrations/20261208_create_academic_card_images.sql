-- Migration aman: tabel metadata gambar kartu Ringkasan Akademik
-- Tidak menghapus/mengubah data existing.

CREATE TABLE IF NOT EXISTS academic_card_images (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  card_key VARCHAR(32) NOT NULL,
  image_path VARCHAR(500) NOT NULL,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT NOT NULL,
  uploaded_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_academic_card_images_card_key (card_key),
  KEY idx_academic_card_images_uploaded_by (uploaded_by),
  CONSTRAINT chk_academic_card_images_card_key CHECK (card_key IN ('submission','thesis','supervisor','progress')),
  CONSTRAINT fk_academic_card_images_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
