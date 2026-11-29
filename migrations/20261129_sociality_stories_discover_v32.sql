-- SOCIALITY Phase 3: stories media, audiences, close-friends and view tracking.
-- Additive migration: preserves existing stories and accounts.
ALTER TABLE sociality_stories
  ADD COLUMN IF NOT EXISTS media_id TEXT,
  ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS appearance JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE sociality_stories
  ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '24 hours');

CREATE INDEX IF NOT EXISTS sociality_stories_active_created_idx
  ON sociality_stories (expires_at, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_stories_media_id_idx
  ON sociality_stories (media_id) WHERE media_id IS NOT NULL;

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

-- Old text-only stories remain public to preserve their previous visibility.
UPDATE sociality_stories
   SET audience = 'public'
 WHERE audience IS NULL OR audience = '';
