-- SOCIALITY V29 — Private, account-owned image backgrounds.
-- Run after the V27 appearance_preferences migration.
-- Small images are stored as binary BYTEA, never inside the preferences JSON.
-- Existing users and content are not changed or deleted.

CREATE TABLE IF NOT EXISTS sociality_user_media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  media_data BYTEA NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 3145728),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (octet_length(media_data) = size_bytes)
);

CREATE INDEX IF NOT EXISTS sociality_user_media_owner_created_idx
  ON sociality_user_media (owner_id, created_at DESC);

COMMENT ON TABLE sociality_user_media IS
  'Private SOCIALITY user-owned image assets for account appearance. Binary content is stored separately from JSON preferences.';
COMMENT ON COLUMN sociality_user_media.owner_id IS
  'SOCIALITY account id; ownership is checked on every upload and read.';
