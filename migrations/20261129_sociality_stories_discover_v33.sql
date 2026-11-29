-- SOCIALITY Phase 3 completion: interactive stories, persistent highlights,
-- and durable Discover pagination / hide preferences. Additive only.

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

CREATE TABLE IF NOT EXISTS sociality_discover_hidden_posts (
  user_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX IF NOT EXISTS sociality_discover_hidden_user_idx
  ON sociality_discover_hidden_posts (user_id, created_at DESC);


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

-- Indexes for the public Discover queries and their engagement lookups.
CREATE INDEX IF NOT EXISTS sociality_posts_public_discover_idx
  ON sociality_posts (created_at DESC, id DESC)
  WHERE status = 'published' AND visibility = 'public';
CREATE INDEX IF NOT EXISTS sociality_reactions_post_user_discover_idx
  ON sociality_reactions (post_id, user_id);
CREATE INDEX IF NOT EXISTS sociality_comments_post_discover_idx
  ON sociality_comments (post_id);
CREATE INDEX IF NOT EXISTS sociality_follows_following_discover_idx
  ON sociality_follows (following_id, follower_id);
