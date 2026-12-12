-- 20261212_add_active_unique_to_supervisor_selection_requests.sql
-- MariaDB 10.4: generated column + unique key memastikan satu permintaan AKTIF per submission.
-- Permintaan historis disetujui/perlu_perbaikan tidak memblokir permintaan baru.

ALTER TABLE supervisor_selection_requests
  ADD COLUMN active_submission_id BIGINT UNSIGNED AS (
    CASE WHEN status = 'menunggu_peninjauan' THEN submission_id ELSE NULL END
  ) PERSISTENT;

ALTER TABLE supervisor_selection_requests
  ADD UNIQUE KEY uq_ssr_active_submission (active_submission_id);
