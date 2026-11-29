-- SOCIALITY V31 / PHASE 2 — public profile presentation and profile images.
-- Run after the V27 and V29 appearance migrations. Additive only; no user data is deleted.

ALTER TABLE sociality_users
  ADD COLUMN IF NOT EXISTS profile_banner_media_id TEXT,
  ADD COLUMN IF NOT EXISTS profile_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_sections JSONB NOT NULL DEFAULT '[{"key":"posts","visible":true},{"key":"highlights","visible":true}]'::jsonb;

CREATE TABLE IF NOT EXISTS sociality_profile_media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('avatar', 'banner')),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  media_data BYTEA NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, kind),
  CHECK (octet_length(media_data) = size_bytes)
);

CREATE INDEX IF NOT EXISTS sociality_profile_media_owner_idx
  ON sociality_profile_media (owner_id, created_at DESC);

COMMENT ON TABLE sociality_profile_media IS
  'User-owned avatar and banner image files; binary content is stored outside profile JSON columns.';
COMMENT ON COLUMN sociality_users.profile_banner_media_id IS
  'Identifier for the current public profile banner stored in sociality_profile_media.';
COMMENT ON COLUMN sociality_users.profile_links IS
  'Validated public external links selected by the profile owner.';
