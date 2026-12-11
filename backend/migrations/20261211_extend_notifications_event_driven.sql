-- Migration: extend notifications for automatic event-driven notifications
-- Target DB only: thesora_db (127.0.0.1:3314). Additive/non-destructive.

ALTER TABLE notifications
  ADD COLUMN event_type VARCHAR(50) NULL AFTER target_type,
  ADD COLUMN event_key VARCHAR(191) NULL AFTER event_type;

ALTER TABLE notifications
  DROP CONSTRAINT chk_notifications_target_type;

ALTER TABLE notifications
  ADD CONSTRAINT chk_notifications_target_type
  CHECK (target_type IN ('all_students', 'selected_students', 'system_event'));

CREATE UNIQUE INDEX uq_notifications_event_key ON notifications (event_key);
