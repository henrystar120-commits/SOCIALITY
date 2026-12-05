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

-- V35 MEDIA STORAGE COMPLETION — R2 stores binary objects; Neon stores metadata only.
-- Existing BYTEA values are retained as legacy rows and remain readable during migration.
ALTER TABLE sociality_user_media
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea',
  ADD COLUMN IF NOT EXISTS storage_key TEXT,
  ADD COLUMN IF NOT EXISTS etag TEXT;
ALTER TABLE sociality_user_media ALTER COLUMN media_data DROP NOT NULL;

ALTER TABLE sociality_profile_media
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea',
  ADD COLUMN IF NOT EXISTS storage_key TEXT,
  ADD COLUMN IF NOT EXISTS etag TEXT;
ALTER TABLE sociality_profile_media ALTER COLUMN media_data DROP NOT NULL;

ALTER TABLE sociality_story_media
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea',
  ADD COLUMN IF NOT EXISTS storage_key TEXT,
  ADD COLUMN IF NOT EXISTS etag TEXT;
ALTER TABLE sociality_story_media ALTER COLUMN media_data DROP NOT NULL;

ALTER TABLE sociality_story_audio
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea',
  ADD COLUMN IF NOT EXISTS storage_key TEXT,
  ADD COLUMN IF NOT EXISTS etag TEXT;
ALTER TABLE sociality_story_audio ALTER COLUMN audio_data DROP NOT NULL;

-- Widen only the old Story size caps. Keep the byte-length consistency checks intact.
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname, conrelid::regclass AS relname
      FROM pg_constraint
     WHERE conrelid = 'sociality_story_media'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%size_bytes%4194304%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.relname, c.conname);
  END LOOP;
  FOR c IN
    SELECT conname, conrelid::regclass AS relname
      FROM pg_constraint
     WHERE conrelid = 'sociality_story_audio'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%size_bytes%4194304%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.relname, c.conname);
  END LOOP;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_story_media_size_r2_chk') THEN
    ALTER TABLE sociality_story_media ADD CONSTRAINT sociality_story_media_size_r2_chk
      CHECK (size_bytes BETWEEN 16 AND 52428800) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_story_audio_size_r2_chk') THEN
    ALTER TABLE sociality_story_audio ADD CONSTRAINT sociality_story_audio_size_r2_chk
      CHECK (size_bytes BETWEEN 16 AND 15728640) NOT VALID;
  END IF;
END $$;

-- Post metadata is additive. Existing text-only posts are preserved and get empty metadata.
DO $$
BEGIN
  IF to_regclass('sociality_posts') IS NOT NULL THEN
    ALTER TABLE sociality_posts
      ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Tout',
      ADD COLUMN IF NOT EXISTS hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS mentions JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS location TEXT;
  END IF;
END $$;

-- Post media never stores file bytes in Neon. Each object is written to private R2.
CREATE TABLE IF NOT EXISTS sociality_post_media (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
  mime_type TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT 'media',
  storage_provider TEXT NOT NULL DEFAULT 'r2' CHECK (storage_provider IN ('r2', 'legacy_bytea')),
  storage_key TEXT NOT NULL,
  etag TEXT,
  size_bytes BIGINT NOT NULL CHECK (size_bytes BETWEEN 16 AND 104857600),
  position SMALLINT NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sociality_post_media_storage_key_uq UNIQUE (storage_key)
);
CREATE INDEX IF NOT EXISTS sociality_post_media_post_position_idx
  ON sociality_post_media (post_id, position, created_at);
CREATE INDEX IF NOT EXISTS sociality_post_media_owner_created_idx
  ON sociality_post_media (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS sociality_profile_media_storage_key_idx
  ON sociality_profile_media (storage_key) WHERE storage_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS sociality_story_media_storage_key_idx
  ON sociality_story_media (storage_key) WHERE storage_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS sociality_story_audio_storage_key_idx
  ON sociality_story_audio (storage_key) WHERE storage_key IS NOT NULL;

-- Add foreign keys only when the source/target column types match exactly.
-- NOT VALID preserves historical rows while enforcing new writes. Metadata rows with R2
-- objects RESTRICT owner deletion until a server-side cleanup deletes the object first;
-- this prevents account deletion from silently orphaning binary files.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('sociality_user_media','owner_id','sociality_users','id','sociality_user_media_owner_fk','RESTRICT'),
      ('sociality_profile_media','owner_id','sociality_users','id','sociality_profile_media_owner_fk','RESTRICT'),
      ('sociality_story_media','owner_id','sociality_users','id','sociality_story_media_owner_fk','RESTRICT'),
      ('sociality_story_audio','owner_id','sociality_users','id','sociality_story_audio_owner_fk','RESTRICT'),
      ('sociality_story_audio','story_id','sociality_stories','id','sociality_story_audio_story_fk','CASCADE'),
      ('sociality_stories','author_id','sociality_users','id','sociality_stories_author_fk','CASCADE'),
      ('sociality_stories','media_id','sociality_story_media','id','sociality_stories_media_fk','SET NULL'),
      ('sociality_story_views','story_id','sociality_stories','id','sociality_story_views_story_fk','CASCADE'),
      ('sociality_story_views','viewer_id','sociality_users','id','sociality_story_views_viewer_fk','CASCADE'),
      ('sociality_story_responses','story_id','sociality_stories','id','sociality_story_responses_story_fk','CASCADE'),
      ('sociality_story_responses','user_id','sociality_users','id','sociality_story_responses_user_fk','CASCADE'),
      ('sociality_story_highlights','owner_id','sociality_users','id','sociality_story_highlights_owner_fk','CASCADE'),
      ('sociality_story_highlights','story_id','sociality_stories','id','sociality_story_highlights_story_fk','CASCADE'),
      ('sociality_close_friends','owner_id','sociality_users','id','sociality_close_friends_owner_fk','CASCADE'),
      ('sociality_close_friends','friend_id','sociality_users','id','sociality_close_friends_friend_fk','CASCADE'),
      ('sociality_discover_hidden_posts','user_id','sociality_users','id','sociality_discover_hidden_user_fk','CASCADE'),
      ('sociality_discover_hidden_posts','post_id','sociality_posts','id','sociality_discover_hidden_post_fk','CASCADE'),
      ('sociality_post_media','owner_id','sociality_users','id','sociality_post_media_owner_fk','RESTRICT'),
      ('sociality_post_media','post_id','sociality_posts','id','sociality_post_media_post_fk','CASCADE')
    ) AS x(child_table,child_column,parent_table,parent_column,constraint_name,delete_action)
  LOOP
    IF to_regclass(r.child_table) IS NOT NULL AND to_regclass(r.parent_table) IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM pg_attribute ca JOIN pg_attribute pa
           ON pa.attrelid=to_regclass(r.parent_table) AND pa.attname=r.parent_column AND pa.attnum>0 AND NOT pa.attisdropped
          WHERE ca.attrelid=to_regclass(r.child_table) AND ca.attname=r.child_column AND ca.attnum>0 AND NOT ca.attisdropped
            AND ca.atttypid=pa.atttypid
       )
       AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname=r.constraint_name AND conrelid=to_regclass(r.child_table)) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I(%I) ON DELETE %s NOT VALID',
        r.child_table,r.constraint_name,r.child_column,r.parent_table,r.parent_column,r.delete_action);
    END IF;
  END LOOP;
END $$;

-- A profile banner reference points to the current media row ID. The upload route
-- replaces that ID on conflict, so this relation must follow the new primary key.
DO $$
BEGIN
  IF to_regclass('sociality_users') IS NOT NULL AND to_regclass('sociality_profile_media') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM pg_attribute child
       JOIN pg_attribute parent ON parent.attrelid='sociality_profile_media'::regclass
         AND parent.attname='id' AND parent.attnum>0 AND NOT parent.attisdropped
       WHERE child.attrelid='sociality_users'::regclass AND child.attname='profile_banner_media_id'
         AND child.attnum>0 AND NOT child.attisdropped AND child.atttypid=parent.atttypid
     )
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_users_profile_banner_media_fk' AND conrelid='sociality_users'::regclass) THEN
    ALTER TABLE sociality_users ADD CONSTRAINT sociality_users_profile_banner_media_fk
      FOREIGN KEY (profile_banner_media_id) REFERENCES sociality_profile_media(id)
      ON UPDATE CASCADE ON DELETE SET NULL NOT VALID;
  END IF;
END $$;

-- Story rows are inserted before their optional audio row. Defer this one edge until COMMIT
-- so the pair can be created in one transaction without an invalid intermediate state.
DO $$
BEGIN
  IF to_regclass('sociality_stories') IS NOT NULL AND to_regclass('sociality_story_audio') IS NOT NULL
     AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='sociality_stories'::regclass AND attname='audio_id' AND atttypid=(SELECT atttypid FROM pg_attribute WHERE attrelid='sociality_story_audio'::regclass AND attname='id' AND attnum>0 AND NOT attisdropped) AND attnum>0 AND NOT attisdropped)
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_stories_audio_fk' AND conrelid='sociality_stories'::regclass) THEN
    ALTER TABLE sociality_stories ADD CONSTRAINT sociality_stories_audio_fk
      FOREIGN KEY (audio_id) REFERENCES sociality_story_audio(id)
      DEFERRABLE INITIALLY DEFERRED NOT VALID;
  END IF;
END $$;

-- Keep each metadata row internally consistent. NOT VALID keeps historical rows untouched
-- while rejecting incomplete references on every new insert/update.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_user_media_storage_ref_chk' AND conrelid='sociality_user_media'::regclass) THEN
    ALTER TABLE sociality_user_media ADD CONSTRAINT sociality_user_media_storage_ref_chk
      CHECK ((storage_provider='r2' AND storage_key IS NOT NULL AND media_data IS NULL) OR
             (storage_provider='legacy_bytea' AND storage_key IS NULL AND media_data IS NOT NULL)) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_profile_media_storage_ref_chk' AND conrelid='sociality_profile_media'::regclass) THEN
    ALTER TABLE sociality_profile_media ADD CONSTRAINT sociality_profile_media_storage_ref_chk
      CHECK ((storage_provider='r2' AND storage_key IS NOT NULL AND media_data IS NULL) OR
             (storage_provider='legacy_bytea' AND storage_key IS NULL AND media_data IS NOT NULL)) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_story_media_storage_ref_chk' AND conrelid='sociality_story_media'::regclass) THEN
    ALTER TABLE sociality_story_media ADD CONSTRAINT sociality_story_media_storage_ref_chk
      CHECK ((storage_provider='r2' AND storage_key IS NOT NULL AND media_data IS NULL) OR
             (storage_provider='legacy_bytea' AND storage_key IS NULL AND media_data IS NOT NULL)) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_story_audio_storage_ref_chk' AND conrelid='sociality_story_audio'::regclass) THEN
    ALTER TABLE sociality_story_audio ADD CONSTRAINT sociality_story_audio_storage_ref_chk
      CHECK ((storage_provider='r2' AND storage_key IS NOT NULL AND audio_data IS NULL) OR
             (storage_provider='legacy_bytea' AND storage_key IS NULL AND audio_data IS NOT NULL)) NOT VALID;
  END IF;
END $$;

-- Dedicated TEXT-keyed ledger. Do not reuse sociality_schema_migrations:
-- older SOCIALITY databases may define its version column as INTEGER.
CREATE TABLE IF NOT EXISTS public.sociality_neon_migration_ledger (
  migration_key TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.sociality_neon_migration_ledger (migration_key, description)
VALUES ('V35_CONSOLIDATED', 'Consolidated SOCIALITY V35 repair: storage metadata, profile, posts, Stories and Discover')
ON CONFLICT (migration_key) DO UPDATE
  SET description = EXCLUDED.description, applied_at = NOW();

COMMIT;
