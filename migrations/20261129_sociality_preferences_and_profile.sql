-- SOCIALITY V27 — Non-destructive account appearance persistence.
-- Run once in the Neon SQL editor before deploying the V27 application files.
-- This only adds nullable/defaulted JSONB and revision columns; existing user data is preserved.

ALTER TABLE sociality_users
  ADD COLUMN IF NOT EXISTS appearance_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS appearance_revision BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS appearance_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS profile_customization JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN sociality_users.appearance_preferences IS
  'Private account-scoped SOCIALITY appearance preferences; media binaries are stored outside this JSON document.';
COMMENT ON COLUMN sociality_users.appearance_revision IS
  'Optimistic concurrency revision for multi-device appearance preference synchronization.';
COMMENT ON COLUMN sociality_users.profile_customization IS
  'Public profile presentation preferences validated by the SOCIALITY application server.';
