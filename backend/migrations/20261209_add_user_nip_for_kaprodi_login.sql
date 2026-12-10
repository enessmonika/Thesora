-- Migration: add NIP for kaprodi login identity (development/local target only when approved)
-- Do NOT run automatically. Run manually only after explicit human approval and target verification.

ALTER TABLE users
    ADD COLUMN nip VARCHAR(50) NULL DEFAULT NULL AFTER email;

CREATE UNIQUE INDEX uq_users_nip ON users (nip);
