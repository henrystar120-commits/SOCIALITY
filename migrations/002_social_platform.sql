-- SOCIALITY v1.1 — functional social modules, media and administration
-- Apply after 001_initial_schema.sql. Safe to re-run.

CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL UNIQUE,
  original_name VARCHAR(180) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  purpose VARCHAR(20) NOT NULL CHECK (purpose IN ('post','story','message','avatar','cover')),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ready_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 minutes')
);
CREATE INDEX IF NOT EXISTS idx_media_assets_owner ON media_assets(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_assets_status_expiry ON media_assets(status, expires_at);

ALTER TABLE post_media ADD COLUMN IF NOT EXISTS media_asset_id UUID REFERENCES media_assets(id) ON DELETE SET NULL;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS media_asset_id UUID REFERENCES media_assets(id) ON DELETE SET NULL;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS caption VARCHAR(500) DEFAULT '';
ALTER TABLE stories ADD COLUMN IF NOT EXISTS visibility VARCHAR(20) NOT NULL DEFAULT 'public';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_asset_id UUID REFERENCES media_assets(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE comments ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS comment_reactions (
  comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(comment_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_comment_reactions_user ON comment_reactions(user_id);

CREATE TABLE IF NOT EXISTS message_reads (
  message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(message_id, user_id)
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  settings JSONB NOT NULL DEFAULT '{"likes":true,"comments":true,"follows":true,"messages":true,"stories":true}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(60) NOT NULL,
  target_type VARCHAR(30),
  target_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status_created ON reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_feed ON posts(created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_stories_active ON stories(expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON messages(conversation_id, created_at DESC) WHERE deleted_at IS NULL;

-- Make counters resilient for legacy rows; API handlers update them transactionally.
UPDATE posts SET likes_count = COALESCE((SELECT COUNT(*) FROM reactions r WHERE r.post_id=posts.id),0)
WHERE likes_count IS NULL OR likes_count < 0;
UPDATE posts SET comments_count = COALESCE((SELECT COUNT(*) FROM comments c WHERE c.post_id=posts.id AND c.deleted_at IS NULL),0)
WHERE comments_count IS NULL OR comments_count < 0;

DO $$ BEGIN
  ALTER TABLE stories ADD CONSTRAINT stories_visibility_check CHECK (visibility IN ('public','followers','private'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Query indexes used by the active feed, moderation and private interactions.
CREATE INDEX IF NOT EXISTS idx_posts_author_created ON posts(author_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_comments_post_created ON comments(post_id, created_at ASC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_follow_requests_recipient_pending ON follow_requests(recipient_id, created_at DESC) WHERE status='pending';
CREATE INDEX IF NOT EXISTS idx_blocks_reverse_lookup ON blocks(blocked_user_id, user_id);
CREATE INDEX IF NOT EXISTS idx_story_views_viewer ON story_views(viewer_id, viewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversation_members_last_read ON conversation_members(conversation_id, user_id, last_read_at);
