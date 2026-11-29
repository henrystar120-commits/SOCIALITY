-- SOCIALITY V34: repair/complete the Phase 2 profile-media and Phase 3 stories schema.
-- Additive and idempotent. Requires the existing sociality_users and sociality_stories base tables.
-- This intentionally restores missing V32 objects as well as V31/V33 objects because an earlier
-- patch may have been uploaded without its migration. No user rows or published content are deleted.

BEGIN;

-- Account appearance/profile columns (V27 + V31). These columns are required by
-- GET /api/profile and the post-upload read-back; missing profile_customization
-- previously made a successful image insert look like a failed upload in the UI.
ALTER TABLE sociality_users
  ADD COLUMN IF NOT EXISTS appearance_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS appearance_revision BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS appearance_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS profile_customization JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_banner_media_id TEXT,
  ADD COLUMN IF NOT EXISTS profile_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_sections JSONB NOT NULL DEFAULT '[{"key":"posts","visible":true},{"key":"highlights","visible":true}]'::jsonb;

-- Private user wallpaper/media table used by Deep Personalization (V29).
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

-- Story audiences, binary media, expiry and view tracking (V32).
ALTER TABLE sociality_stories
  ADD COLUMN IF NOT EXISTS media_id TEXT,
  ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS appearance JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE sociality_stories
  ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '24 hours');

CREATE TABLE IF NOT EXISTS sociality_story_media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  media_data BYTEA NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 4194304),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (octet_length(media_data) = size_bytes)
);
CREATE INDEX IF NOT EXISTS sociality_story_media_owner_idx
  ON sociality_story_media (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sociality_story_views (
  story_id TEXT NOT NULL,
  viewer_id TEXT NOT NULL,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (story_id, viewer_id)
);
CREATE INDEX IF NOT EXISTS sociality_story_views_story_idx
  ON sociality_story_views (story_id, viewed_at DESC);

CREATE TABLE IF NOT EXISTS sociality_close_friends (
  owner_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_id, friend_id),
  CHECK (owner_id <> friend_id)
);
CREATE INDEX IF NOT EXISTS sociality_close_friends_friend_idx
  ON sociality_close_friends (friend_id, owner_id);

-- Interactive stickers, answers, highlights and user-hidden Discover posts (V33).
ALTER TABLE sociality_stories
  ADD COLUMN IF NOT EXISTS interactive JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS audio_id TEXT;

CREATE TABLE IF NOT EXISTS sociality_story_responses (
  story_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  response JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (story_id, user_id)
);
CREATE INDEX IF NOT EXISTS sociality_story_responses_story_idx
  ON sociality_story_responses (story_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS sociality_story_highlights (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  story_id TEXT NOT NULL,
  title VARCHAR(48) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, story_id)
);
CREATE INDEX IF NOT EXISTS sociality_story_highlights_owner_idx
  ON sociality_story_highlights (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sociality_story_audio (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  audio_data BYTEA NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 4194304),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (octet_length(audio_data) = size_bytes),
  UNIQUE (story_id)
);
CREATE INDEX IF NOT EXISTS sociality_story_audio_owner_idx
  ON sociality_story_audio (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sociality_discover_hidden_posts (
  user_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX IF NOT EXISTS sociality_discover_hidden_user_idx
  ON sociality_discover_hidden_posts (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS sociality_stories_active_created_idx
  ON sociality_stories (expires_at, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_stories_media_id_idx
  ON sociality_stories (media_id) WHERE media_id IS NOT NULL;

-- Preserve old text-only stories as public so the migration never hides existing content.
UPDATE sociality_stories SET audience = 'public' WHERE audience IS NULL OR audience = '';

COMMIT;
