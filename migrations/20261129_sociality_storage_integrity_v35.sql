-- SOCIALITY V35 — consolidated, non-destructive storage + stories + Discover repair.
-- Run this ONE migration in Neon after the existing SOCIALITY base schema (V1–V26).
-- It re-applies the additive schema supplied by V27/V29/V31/V32/V33/V34 and repairs
-- a critical gap: V32/V34 indexed sociality_stories.expires_at without ensuring that
-- expires_at (or created_at) existed. No user/content rows are dropped or truncated.

BEGIN;

DO $$
BEGIN
  IF to_regclass('sociality_users') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V35 prerequisite missing: sociality_users. Apply the base SOCIALITY migrations V1–V26 first.';
  END IF;
  IF to_regclass('sociality_stories') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V35 prerequisite missing: sociality_stories. Apply the base SOCIALITY stories migration first.';
  END IF;
END $$;

-- V27 + V31: account appearance and profile customization.
ALTER TABLE sociality_users
  ADD COLUMN IF NOT EXISTS appearance_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS appearance_revision BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS appearance_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS profile_customization JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_banner_media_id TEXT,
  ADD COLUMN IF NOT EXISTS profile_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_sections JSONB NOT NULL
    DEFAULT '[{"key":"posts","visible":true},{"key":"highlights","visible":true}]'::jsonb;

-- V29: private wallpaper assets. Preserve every existing binary row.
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

-- V31: avatars and profile banners.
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

-- V32/V34 repair: add the missing story timestamp columns BEFORE defaults/indexes.
-- Existing non-NULL timestamps remain untouched. NULL timestamps are backfilled safely.
ALTER TABLE sociality_stories
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS media_id TEXT,
  ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS appearance JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS interactive JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS audio_id TEXT;

UPDATE sociality_stories
   SET created_at = COALESCE(created_at, NOW())
 WHERE created_at IS NULL;

UPDATE sociality_stories
   SET expires_at = COALESCE(expires_at, created_at + INTERVAL '24 hours')
 WHERE expires_at IS NULL;

ALTER TABLE sociality_stories
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '24 hours'),
  ALTER COLUMN expires_at SET NOT NULL;

-- Binary media for stories (4 MiB maximum per asset in the current beta).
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

-- V33: interactive answers, highlights, audio and hidden Discover posts.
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

-- Keep legacy text-only stories visible; do not reset audience values already set.
UPDATE sociality_stories
   SET audience = 'public'
 WHERE audience IS NULL OR audience = '';

-- Add Discover indexes only when the base V1–V26 tables and their columns exist.
-- Missing base tables are reported by /api/health/social-features; never fabricate them.
DO $$
BEGIN
  IF to_regclass('sociality_posts') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='sociality_posts' AND column_name='created_at')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='sociality_posts' AND column_name='id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='sociality_posts' AND column_name='status')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='sociality_posts' AND column_name='visibility') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_posts_public_discover_idx ON sociality_posts (created_at DESC, id DESC) WHERE status = ''published'' AND visibility = ''public''';
  END IF;

  IF to_regclass('sociality_reactions') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='sociality_reactions' AND column_name='post_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='sociality_reactions' AND column_name='user_id') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_reactions_post_user_discover_idx ON sociality_reactions (post_id, user_id)';
  END IF;

  IF to_regclass('sociality_comments') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='sociality_comments' AND column_name='post_id') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_comments_post_discover_idx ON sociality_comments (post_id)';
  END IF;

  IF to_regclass('sociality_follows') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='sociality_follows' AND column_name='following_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='sociality_follows' AND column_name='follower_id') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_follows_following_discover_idx ON sociality_follows (following_id, follower_id)';
  END IF;
END $$;

-- Tiny migration ledger for this consolidated storage repair only.
CREATE TABLE IF NOT EXISTS sociality_schema_migrations (
  version TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO sociality_schema_migrations (version, description)
VALUES ('V35', 'Consolidated additive repair: account appearance, private/profile media, stories, audio, highlights and Discover')
ON CONFLICT (version) DO NOTHING;

COMMIT;
