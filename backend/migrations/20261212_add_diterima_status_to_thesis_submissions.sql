-- 20261212_add_diterima_status_to_thesis_submissions.sql
-- Menambahkan status 'diterima' pada thesis_submissions untuk alur: menunggu_peninjauan -> diterima (Kapros accept) -> ditetapkan (penetapan pembimbing).
-- Aman: hanya memperluas CHECK constraint; tidak menghapus/mengubah data.

ALTER TABLE thesis_submissions
  DROP CHECK chk_thesis_submissions_status;

ALTER TABLE thesis_submissions
  ADD CONSTRAINT chk_thesis_submissions_status
  CHECK (status in ('menunggu_peninjauan','diterima','ditetapkan','ditolak'));
