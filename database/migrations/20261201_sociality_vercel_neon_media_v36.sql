-- SOCIALITY V36 — Vercel + Neon PostgreSQL + Neon Object Storage
-- Additive migration: preserves existing accounts, posts, stories and messages.
-- Apply this file to the Neon production branch before deploying the application.

BEGIN;

ALTER TABLE public.sociality_users
  ADD COLUMN IF NOT EXISTS profile_banner_url TEXT;

-- SOCIALITY supports registration without an email address.
ALTER TABLE public.sociality_users
  ALTER COLUMN email DROP NOT NULL;

ALTER TABLE public.sociality_posts
  ADD COLUMN IF NOT EXISTS category VARCHAR(40) NOT NULL DEFAULT 'Lifestyle',
  ADD COLUMN IF NOT EXISTS media_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.sociality_stories
  ADD COLUMN IF NOT EXISTS media_id UUID,
  ADD COLUMN IF NOT EXISTS media_type VARCHAR(12),
  ADD COLUMN IF NOT EXISTS audience VARCHAR(24) NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS appearance JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.sociality_messages
  ADD COLUMN IF NOT EXISTS media_id UUID;

CREATE TABLE IF NOT EXISTS public.sociality_media_assets (
  id UUID PRIMARY KEY,
  owner_id TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  original_name VARCHAR(180) NOT NULL DEFAULT 'fichier',
  content_type VARCHAR(120) NOT NULL,
  byte_size BIGINT NOT NULL CHECK (byte_size >= 0),
  kind VARCHAR(24) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'ready', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  uploaded_at TIMESTAMPTZ
);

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
