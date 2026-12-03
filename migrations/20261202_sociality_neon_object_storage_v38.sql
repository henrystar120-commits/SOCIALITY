-- SOCIALITY V38 — Neon Object Storage compatibility for the GitHub V35 app.
-- Additive and replay-safe. Existing generic V37 media assets are kept untouched.
-- The historical `r2` marker is retained in storage_provider because the V35
-- route layer and existing CHECK constraints use it for external S3 objects.
-- The actual object endpoint/credentials are Neon Object Storage (AWS_* env vars).

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.sociality_users') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V38 prerequisite missing: public.sociality_users';
  END IF;
  IF to_regclass('public.sociality_posts') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V38 prerequisite missing: public.sociality_posts';
  END IF;
  IF to_regclass('public.sociality_stories') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V38 prerequisite missing: public.sociality_stories';
  END IF;
END $$;

-- V27/V31 profile fields used by the current GitHub frontend and profile APIs.
ALTER TABLE public.sociality_users
  ADD COLUMN IF NOT EXISTS appearance_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS appearance_revision BIGINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS appearance_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS profile_customization JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_banner_media_id TEXT,
  ADD COLUMN IF NOT EXISTS profile_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_sections JSONB NOT NULL
    DEFAULT '[{"key":"posts","visible":true},{"key":"highlights","visible":true}]'::jsonb;

-- Story columns expected by the GitHub V35 routes. Existing values are preserved.
ALTER TABLE public.sociality_stories
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS media_id TEXT,
  ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS appearance JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS interactive JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS audio_id TEXT;

UPDATE public.sociality_stories
   SET created_at = COALESCE(created_at, NOW())
 WHERE created_at IS NULL;

UPDATE public.sociality_stories
   SET expires_at = COALESCE(expires_at, created_at + INTERVAL '24 hours')
 WHERE expires_at IS NULL;

ALTER TABLE public.sociality_stories
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '24 hours'),
  ALTER COLUMN expires_at SET NOT NULL;

UPDATE public.sociality_stories
   SET audience = 'public'
 WHERE audience IS NULL OR audience = '';

-- Add current post metadata fields without touching the V37-specific extra columns.
ALTER TABLE public.sociality_posts
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Tout',
  ADD COLUMN IF NOT EXISTS hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS mentions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS location TEXT;

-- The V37 table named sociality_post_media has only (post_id, media_id, position).
-- Preserve it intact under a legacy name, then create the exact V35 table required
-- by the current GitHub routes. No legacy rows are deleted or rewritten.
DO $$
DECLARE has_current_shape BOOLEAN;
BEGIN
  IF to_regclass('public.sociality_post_media') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema='public'
         AND table_name='sociality_post_media'
         AND column_name='storage_provider'
    ) INTO has_current_shape;

    IF NOT has_current_shape THEN
      IF to_regclass('public.sociality_post_media_legacy_v37') IS NOT NULL THEN
        RAISE EXCEPTION 'Both sociality_post_media (legacy shape) and sociality_post_media_legacy_v37 already exist; manual reconciliation is required.';
      END IF;
      ALTER TABLE public.sociality_post_media RENAME TO sociality_post_media_legacy_v37;
    END IF;
  END IF;
END $$;

-- Private profile wallpaper files.
CREATE TABLE IF NOT EXISTS public.sociality_user_media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
  media_data BYTEA,
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 16 AND 3145728),
  storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea' CHECK (storage_provider IN ('r2','legacy_bytea')),
  storage_key TEXT,
  etag TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (media_data IS NULL OR octet_length(media_data)=size_bytes)
);

-- Profile avatar and banner files.
CREATE TABLE IF NOT EXISTS public.sociality_profile_media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('avatar','banner')),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
  media_data BYTEA,
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 16 AND 5242880),
  storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea' CHECK (storage_provider IN ('r2','legacy_bytea')),
  storage_key TEXT,
  etag TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, kind),
  CHECK (media_data IS NULL OR octet_length(media_data)=size_bytes)
);

-- Story image/video files.
CREATE TABLE IF NOT EXISTS public.sociality_story_media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  media_data BYTEA,
  size_bytes BIGINT NOT NULL CHECK (size_bytes BETWEEN 16 AND 52428800),
  storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea' CHECK (storage_provider IN ('r2','legacy_bytea')),
  storage_key TEXT,
  etag TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (media_data IS NULL OR octet_length(media_data)=size_bytes)
);

-- Story audio files.
CREATE TABLE IF NOT EXISTS public.sociality_story_audio (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  audio_data BYTEA,
  size_bytes BIGINT NOT NULL CHECK (size_bytes BETWEEN 16 AND 15728640),
  storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea' CHECK (storage_provider IN ('r2','legacy_bytea')),
  storage_key TEXT,
  etag TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (story_id),
  CHECK (audio_data IS NULL OR octet_length(audio_data)=size_bytes)
);

-- If any of the V35 tables already existed, make their BYTEA column nullable so
-- newly uploaded Neon objects can be represented by metadata + storage_key.
ALTER TABLE public.sociality_user_media
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea',
  ADD COLUMN IF NOT EXISTS storage_key TEXT,
  ADD COLUMN IF NOT EXISTS etag TEXT;
ALTER TABLE public.sociality_user_media ALTER COLUMN media_data DROP NOT NULL;

ALTER TABLE public.sociality_profile_media
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea',
  ADD COLUMN IF NOT EXISTS storage_key TEXT,
  ADD COLUMN IF NOT EXISTS etag TEXT;
ALTER TABLE public.sociality_profile_media ALTER COLUMN media_data DROP NOT NULL;

ALTER TABLE public.sociality_story_media
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea',
  ADD COLUMN IF NOT EXISTS storage_key TEXT,
  ADD COLUMN IF NOT EXISTS etag TEXT;
ALTER TABLE public.sociality_story_media ALTER COLUMN media_data DROP NOT NULL;

ALTER TABLE public.sociality_story_audio
  ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'legacy_bytea',
  ADD COLUMN IF NOT EXISTS storage_key TEXT,
  ADD COLUMN IF NOT EXISTS etag TEXT;
ALTER TABLE public.sociality_story_audio ALTER COLUMN audio_data DROP NOT NULL;

-- Story views, close friends, responses, highlights and hidden Discover posts.
CREATE TABLE IF NOT EXISTS public.sociality_story_views (
  story_id TEXT NOT NULL,
  viewer_id TEXT NOT NULL,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (story_id, viewer_id)
);
CREATE TABLE IF NOT EXISTS public.sociality_close_friends (
  owner_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_id, friend_id),
  CHECK (owner_id <> friend_id)
);
CREATE TABLE IF NOT EXISTS public.sociality_story_responses (
  story_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  response JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (story_id, user_id)
);
CREATE TABLE IF NOT EXISTS public.sociality_story_highlights (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  story_id TEXT NOT NULL,
  title VARCHAR(48) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, story_id)
);
CREATE TABLE IF NOT EXISTS public.sociality_discover_hidden_posts (
  user_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id)
);

-- Current V35 post-media table. Keep the legacy V37 table above for reference.
CREATE TABLE IF NOT EXISTS public.sociality_post_media (
  id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('image','video')),
  mime_type TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT 'media',
  storage_provider TEXT NOT NULL DEFAULT 'r2' CHECK (storage_provider IN ('r2','legacy_bytea')),
  storage_key TEXT NOT NULL,
  etag TEXT,
  size_bytes BIGINT NOT NULL CHECK (size_bytes BETWEEN 16 AND 104857600),
  position SMALLINT NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sociality_post_media_neon_v38_pkey PRIMARY KEY (id),
  CONSTRAINT sociality_post_media_neon_v38_storage_key_uq UNIQUE (storage_key)
);

-- Repoint story media references from the temporary V37 generic asset registry
-- to the V35 story-media table. Existing rows remain in place; the FK is NOT VALID
-- so historical references are not scanned or discarded during this additive repair.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.sociality_stories'::regclass
       AND contype = 'f'
       AND EXISTS (
         SELECT 1
           FROM unnest(conkey) AS key(attnum)
           JOIN pg_attribute a
             ON a.attrelid = 'public.sociality_stories'::regclass
            AND a.attnum = key.attnum
          WHERE a.attname = 'media_id'
       )
  LOOP
    EXECUTE format('ALTER TABLE public.sociality_stories DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

-- Storage consistency checks accept Neon S3 objects using the existing `r2` marker,
-- and preserve BYTEA-backed legacy rows as `legacy_bytea`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_user_media_v38_storage_ref_chk' AND conrelid='public.sociality_user_media'::regclass) THEN
    ALTER TABLE public.sociality_user_media ADD CONSTRAINT sociality_user_media_v38_storage_ref_chk
      CHECK ((storage_provider='r2' AND storage_key IS NOT NULL AND media_data IS NULL) OR
             (storage_provider='legacy_bytea' AND storage_key IS NULL AND media_data IS NOT NULL)) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_profile_media_v38_storage_ref_chk' AND conrelid='public.sociality_profile_media'::regclass) THEN
    ALTER TABLE public.sociality_profile_media ADD CONSTRAINT sociality_profile_media_v38_storage_ref_chk
      CHECK ((storage_provider='r2' AND storage_key IS NOT NULL AND media_data IS NULL) OR
             (storage_provider='legacy_bytea' AND storage_key IS NULL AND media_data IS NOT NULL)) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_story_media_v38_storage_ref_chk' AND conrelid='public.sociality_story_media'::regclass) THEN
    ALTER TABLE public.sociality_story_media ADD CONSTRAINT sociality_story_media_v38_storage_ref_chk
      CHECK ((storage_provider='r2' AND storage_key IS NOT NULL AND media_data IS NULL) OR
             (storage_provider='legacy_bytea' AND storage_key IS NULL AND media_data IS NOT NULL)) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_story_audio_v38_storage_ref_chk' AND conrelid='public.sociality_story_audio'::regclass) THEN
    ALTER TABLE public.sociality_story_audio ADD CONSTRAINT sociality_story_audio_v38_storage_ref_chk
      CHECK ((storage_provider='r2' AND storage_key IS NOT NULL AND audio_data IS NULL) OR
             (storage_provider='legacy_bytea' AND storage_key IS NULL AND audio_data IS NOT NULL)) NOT VALID;
  END IF;
END $$;

-- Indexes used by current SOCIALITY media and Stories queries.
CREATE INDEX IF NOT EXISTS sociality_user_media_v38_owner_created_idx
  ON public.sociality_user_media (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_profile_media_v38_owner_created_idx
  ON public.sociality_profile_media (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_story_media_v38_owner_created_idx
  ON public.sociality_story_media (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_story_audio_v38_owner_created_idx
  ON public.sociality_story_audio (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_story_views_v38_story_idx
  ON public.sociality_story_views (story_id, viewed_at DESC);
CREATE INDEX IF NOT EXISTS sociality_close_friends_v38_friend_idx
  ON public.sociality_close_friends (friend_id, owner_id);
CREATE INDEX IF NOT EXISTS sociality_story_responses_v38_story_idx
  ON public.sociality_story_responses (story_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS sociality_story_highlights_v38_owner_idx
  ON public.sociality_story_highlights (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_discover_hidden_v38_user_idx
  ON public.sociality_discover_hidden_posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_stories_v38_active_created_idx
  ON public.sociality_stories (expires_at, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_stories_v38_media_id_idx
  ON public.sociality_stories (media_id) WHERE media_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS sociality_post_media_v38_post_position_idx
  ON public.sociality_post_media (post_id, position, created_at);
CREATE INDEX IF NOT EXISTS sociality_post_media_v38_owner_created_idx
  ON public.sociality_post_media (owner_id, created_at DESC);

-- Add the new foreign keys only when identifiers have matching PostgreSQL types.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('sociality_user_media','owner_id','sociality_users','id','sociality_user_media_v38_owner_fk','RESTRICT'),
      ('sociality_profile_media','owner_id','sociality_users','id','sociality_profile_media_v38_owner_fk','RESTRICT'),
      ('sociality_story_media','owner_id','sociality_users','id','sociality_story_media_v38_owner_fk','RESTRICT'),
      ('sociality_story_audio','owner_id','sociality_users','id','sociality_story_audio_v38_owner_fk','RESTRICT'),
      ('sociality_story_audio','story_id','sociality_stories','id','sociality_story_audio_v38_story_fk','CASCADE'),
      ('sociality_stories','media_id','sociality_story_media','id','sociality_stories_v38_media_fk','SET NULL'),
      ('sociality_story_views','story_id','sociality_stories','id','sociality_story_views_v38_story_fk','CASCADE'),
      ('sociality_story_views','viewer_id','sociality_users','id','sociality_story_views_v38_viewer_fk','CASCADE'),
      ('sociality_story_responses','story_id','sociality_stories','id','sociality_story_responses_v38_story_fk','CASCADE'),
      ('sociality_story_responses','user_id','sociality_users','id','sociality_story_responses_v38_user_fk','CASCADE'),
      ('sociality_story_highlights','owner_id','sociality_users','id','sociality_story_highlights_v38_owner_fk','CASCADE'),
      ('sociality_story_highlights','story_id','sociality_stories','id','sociality_story_highlights_v38_story_fk','CASCADE'),
      ('sociality_close_friends','owner_id','sociality_users','id','sociality_close_friends_v38_owner_fk','CASCADE'),
      ('sociality_close_friends','friend_id','sociality_users','id','sociality_close_friends_v38_friend_fk','CASCADE'),
      ('sociality_discover_hidden_posts','user_id','sociality_users','id','sociality_discover_hidden_v38_user_fk','CASCADE'),
      ('sociality_discover_hidden_posts','post_id','sociality_posts','id','sociality_discover_hidden_v38_post_fk','CASCADE'),
      ('sociality_post_media','owner_id','sociality_users','id','sociality_post_media_v38_owner_fk','RESTRICT'),
      ('sociality_post_media','post_id','sociality_posts','id','sociality_post_media_v38_post_fk','CASCADE')
    ) AS x(child_table,child_column,parent_table,parent_column,constraint_name,delete_action)
  LOOP
    IF to_regclass('public.' || r.child_table) IS NOT NULL
       AND to_regclass('public.' || r.parent_table) IS NOT NULL
       AND EXISTS (
         SELECT 1
           FROM pg_attribute ca
           JOIN pg_attribute pa
             ON pa.attrelid=to_regclass('public.' || r.parent_table)
            AND pa.attname=r.parent_column
            AND pa.attnum>0 AND NOT pa.attisdropped
          WHERE ca.attrelid=to_regclass('public.' || r.child_table)
            AND ca.attname=r.child_column
            AND ca.attnum>0 AND NOT ca.attisdropped
            AND ca.atttypid=pa.atttypid
       )
       AND NOT EXISTS (
         SELECT 1 FROM pg_constraint
          WHERE conname=r.constraint_name
            AND conrelid=to_regclass('public.' || r.child_table)
       ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.%I(%I) ON DELETE %s NOT VALID',
        r.child_table, r.constraint_name, r.child_column,
        r.parent_table, r.parent_column, r.delete_action
      );
    END IF;
  END LOOP;
END $$;

-- Keep the banner reference aligned with the new profile media table.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname='sociality_users_v38_profile_banner_fk'
       AND conrelid='public.sociality_users'::regclass
  ) THEN
    ALTER TABLE public.sociality_users
      ADD CONSTRAINT sociality_users_v38_profile_banner_fk
      FOREIGN KEY (profile_banner_media_id)
      REFERENCES public.sociality_profile_media(id)
      ON UPDATE CASCADE ON DELETE SET NULL NOT VALID;
  END IF;
END $$;

-- Stories insert the story row before the optional audio row; defer this FK to COMMIT.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname='sociality_stories_v38_audio_fk'
       AND conrelid='public.sociality_stories'::regclass
  ) THEN
    ALTER TABLE public.sociality_stories
      ADD CONSTRAINT sociality_stories_v38_audio_fk
      FOREIGN KEY (audio_id) REFERENCES public.sociality_story_audio(id)
      DEFERRABLE INITIALLY DEFERRED NOT VALID;
  END IF;
END $$;

-- Do not reuse sociality_schema_migrations: older SOCIALITY databases may
-- have its `version` column typed INTEGER. Keep named migrations in a dedicated
-- ledger with a TEXT primary key, without altering the legacy ledger.
CREATE TABLE IF NOT EXISTS public.sociality_neon_migration_ledger (
  migration_key TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.sociality_neon_migration_ledger (migration_key, description)
VALUES ('V38_NEON_OBJECT_STORAGE', 'GitHub V35 media schema bridged to Neon Object Storage; V37 legacy tables retained')
ON CONFLICT (migration_key) DO UPDATE
  SET description=EXCLUDED.description, applied_at=NOW();

COMMIT;
