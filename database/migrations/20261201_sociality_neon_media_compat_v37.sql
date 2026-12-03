-- SOCIALITY V37 — compatibility migration for the existing TEXT-based media schema.
-- Additive and re-runnable. Keeps legacy columns and the existing TEXT foreign keys.
-- Apply to the Neon production branch only after confirming the project/branch.

BEGIN;

-- Existing profiles.
ALTER TABLE public.sociality_users
  ADD COLUMN IF NOT EXISTS profile_banner_url TEXT;
ALTER TABLE public.sociality_users
  ALTER COLUMN email DROP NOT NULL;

-- Existing posts table.
ALTER TABLE public.sociality_posts
  ADD COLUMN IF NOT EXISTS category VARCHAR(40) NOT NULL DEFAULT 'Lifestyle',
  ADD COLUMN IF NOT EXISTS media_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- media_id already exists as TEXT in the current stories/messages schema.
-- Keep it TEXT so its existing foreign keys to sociality_media_assets(id) remain valid.
ALTER TABLE public.sociality_stories
  ADD COLUMN IF NOT EXISTS media_id TEXT,
  ADD COLUMN IF NOT EXISTS media_type VARCHAR(12),
  ADD COLUMN IF NOT EXISTS audience VARCHAR(24) NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS appearance JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.sociality_messages
  ADD COLUMN IF NOT EXISTS media_id TEXT;

-- Preserve the existing legacy media columns (provider, storage_key, public_url,
-- media_type, mime_type, file_size) and add the columns used by Neon Object Storage.
ALTER TABLE public.sociality_media_assets
  ADD COLUMN IF NOT EXISTS object_key TEXT,
  ADD COLUMN IF NOT EXISTS original_name VARCHAR(180) NOT NULL DEFAULT 'fichier',
  ADD COLUMN IF NOT EXISTS content_type VARCHAR(120),
  ADD COLUMN IF NOT EXISTS byte_size BIGINT,
  ADD COLUMN IF NOT EXISTS kind VARCHAR(24),
  ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS uploaded_at TIMESTAMPTZ;

-- New inserts must satisfy the legacy NOT NULL columns as well.
ALTER TABLE public.sociality_media_assets
  ALTER COLUMN provider SET DEFAULT 'neon-object-storage',
  ALTER COLUMN media_type SET DEFAULT 'asset';

-- Make legacy key/metadata available to code that still reads old names.
-- Existing rows are not reclassified or marked ready automatically.
UPDATE public.sociality_media_assets
   SET object_key = COALESCE(object_key, storage_key),
       content_type = COALESCE(content_type, mime_type),
       byte_size = COALESCE(byte_size, file_size),
       kind = COALESCE(kind, CASE
         WHEN lower(COALESCE(media_type, '')) IN ('image', 'photo', 'avatar', 'banner') THEN 'asset'
         WHEN lower(COALESCE(media_type, '')) IN ('video') THEN 'video'
         WHEN lower(COALESCE(media_type, '')) IN ('audio') THEN 'audio'
         ELSE 'asset'
       END)
 WHERE object_key IS NULL
    OR content_type IS NULL
    OR byte_size IS NULL
    OR kind IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS sociality_media_assets_object_key_uidx
  ON public.sociality_media_assets (object_key)
  WHERE object_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS sociality_media_assets_owner_created_idx
  ON public.sociality_media_assets (owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS sociality_media_assets_status_created_idx
  ON public.sociality_media_assets (status, created_at DESC);

CREATE INDEX IF NOT EXISTS sociality_stories_media_id_idx
  ON public.sociality_stories (media_id)
  WHERE media_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS sociality_messages_media_id_idx
  ON public.sociality_messages (media_id)
  WHERE media_id IS NOT NULL;

COMMIT;
