-- SOCIALITY V62 — feed synchronization / media-reference integrity.
-- Additive and replay-safe. Does not delete posts, comments, reactions or media objects.
-- Run once against the Neon database/branch used by Vercel Production.

BEGIN;

DO $$
DECLARE
  v_user_type TEXT;
  v_post_type TEXT;
BEGIN
  -- Do not manufacture empty core tables: fail clearly if the original SOCIALITY
  -- schema is not present. The objects below are optional feed/video adjuncts.
  IF to_regclass('public.sociality_users') IS NULL
     OR to_regclass('public.sociality_sessions') IS NULL
     OR to_regclass('public.sociality_posts') IS NULL
     OR to_regclass('public.sociality_post_media') IS NULL
     OR to_regclass('public.sociality_reactions') IS NULL
     OR to_regclass('public.sociality_comments') IS NULL
     OR to_regclass('public.sociality_follows') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V62 prerequisites missing: users, sessions, posts, post_media, reactions, comments and follows must exist in schema public.';
  END IF;

  SELECT format_type(a.atttypid, a.atttypmod) INTO v_user_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.sociality_users'::regclass
     AND a.attname = 'id' AND a.attnum > 0 AND NOT a.attisdropped;
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_post_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.sociality_posts'::regclass
     AND a.attname = 'id' AND a.attnum > 0 AND NOT a.attisdropped;

  IF v_user_type IS NULL OR v_post_type IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V62 cannot determine the existing user/post identifier types.';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_user_identity_badges (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      badge_key TEXT NOT NULL CHECK (badge_key IN ('founder','cofounder','tester','tester_premium','ambassador','partner','official','verified')),
      granted_by %1$s REFERENCES public.sociality_users(id) ON DELETE SET NULL,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ,
      note TEXT CHECK (note IS NULL OR char_length(note) <= 240),
      PRIMARY KEY (user_id, badge_key)
    )
  $ddl$, v_user_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_profile_field_privacy (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      field_key TEXT NOT NULL,
      visibility TEXT NOT NULL CHECK (visibility IN ('public','followers','friends','private')),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, field_key)
    )
  $ddl$, v_user_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_post_saves (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      post_id %2$s NOT NULL REFERENCES public.sociality_posts(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, post_id)
    )
  $ddl$, v_user_type, v_post_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_post_shares (
      id UUID PRIMARY KEY,
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      post_id %2$s NOT NULL REFERENCES public.sociality_posts(id) ON DELETE CASCADE,
      share_target TEXT NOT NULL DEFAULT 'copy_link' CHECK (share_target IN ('copy_link','native_share','message')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, v_user_type, v_post_type);

  -- V38 defined close-friends identifiers as TEXT. Keep that compatible shape.
  CREATE TABLE IF NOT EXISTS public.sociality_close_friends (
    owner_id TEXT NOT NULL,
    friend_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (owner_id, friend_id),
    CHECK (owner_id <> friend_id)
  );

  -- V48 durable video processing metadata. Original objects remain untouched.
  CREATE TABLE IF NOT EXISTS public.sociality_video_jobs (
    id TEXT PRIMARY KEY,
    media_id TEXT NOT NULL REFERENCES public.sociality_post_media(id) ON DELETE CASCADE,
    post_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    requested_by TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('standard','premium')),
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','completed','failed','cancelled')),
    stage TEXT NOT NULL DEFAULT 'queued',
    progress SMALLINT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
    source_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    output_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    manifest_key TEXT,
    error_code TEXT,
    error_message TEXT,
    cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
    attempt_count SMALLINT NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    max_attempts SMALLINT NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
    worker_id TEXT,
    locked_at TIMESTAMPTZ,
    heartbeat_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.sociality_video_variants (
    id BIGSERIAL PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES public.sociality_video_jobs(id) ON DELETE CASCADE,
    media_id TEXT NOT NULL REFERENCES public.sociality_post_media(id) ON DELETE CASCADE,
    variant_key TEXT NOT NULL,
    label TEXT NOT NULL,
    width INTEGER NOT NULL CHECK (width > 0),
    height INTEGER NOT NULL CHECK (height > 0),
    bitrate BIGINT NOT NULL DEFAULT 0,
    object_key TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL DEFAULT 'application/vnd.apple.mpegurl',
    size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(job_id, variant_key)
  );

  CREATE TABLE IF NOT EXISTS public.sociality_video_workers (
    worker_id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','processing','stopping','error')),
    current_job_id TEXT,
    version TEXT NOT NULL DEFAULT 'v48',
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    details JSONB NOT NULL DEFAULT '{}'::jsonb
  );

  CREATE TABLE IF NOT EXISTS public.sociality_video_settings (
    settings_key TEXT PRIMARY KEY,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  INSERT INTO public.sociality_video_settings(settings_key, settings)
  VALUES ('engine', '{"enabled":true,"premiumEnabled":true,"maxOutputHeight":2160,"segmentSeconds":6,"maxAttempts":3}'::jsonb)
  ON CONFLICT (settings_key) DO NOTHING;

  ALTER TABLE public.sociality_users
    ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'personal',
    ADD COLUMN IF NOT EXISTS subscription_tier TEXT NOT NULL DEFAULT 'free',
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'none',
    ADD COLUMN IF NOT EXISTS profile_banner_media_id TEXT,
    ADD COLUMN IF NOT EXISTS profile_links JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS profile_sections JSONB NOT NULL DEFAULT '[{"key":"posts","visible":true},{"key":"highlights","visible":true}]'::jsonb,
    ADD COLUMN IF NOT EXISTS profile_customization JSONB NOT NULL DEFAULT '{}'::jsonb;

  ALTER TABLE public.sociality_posts
    ADD COLUMN IF NOT EXISTS download_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS premium_no_watermark_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
  EXECUTE format('ALTER TABLE public.sociality_posts ADD COLUMN IF NOT EXISTS deleted_by %s', v_user_type);
  ALTER TABLE public.sociality_post_media
    ADD COLUMN IF NOT EXISTS media_data BYTEA,
    ADD COLUMN IF NOT EXISTS etag TEXT,
    ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'not_requested',
    ADD COLUMN IF NOT EXISTS source_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS active_video_job_id TEXT;

  -- Repair additive metadata columns if a prior deployment created a partial
  -- auxiliary table. Core identity columns are not fabricated or backfilled.
  ALTER TABLE public.sociality_user_identity_badges
    ADD COLUMN IF NOT EXISTS badge_key TEXT,
    ADD COLUMN IF NOT EXISTS granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS note TEXT;
  ALTER TABLE public.sociality_profile_field_privacy
    ADD COLUMN IF NOT EXISTS field_key TEXT,
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
  ALTER TABLE public.sociality_post_saves
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
  ALTER TABLE public.sociality_post_shares
    ADD COLUMN IF NOT EXISTS id UUID,
    ADD COLUMN IF NOT EXISTS share_target TEXT NOT NULL DEFAULT 'copy_link',
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
  ALTER TABLE public.sociality_video_jobs
    ADD COLUMN IF NOT EXISTS media_id TEXT,
    ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'standard',
    ADD COLUMN IF NOT EXISTS progress SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'queued',
    ADD COLUMN IF NOT EXISTS manifest_key TEXT,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS stage TEXT NOT NULL DEFAULT 'queued',
    ADD COLUMN IF NOT EXISTS source_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS output_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS error_code TEXT,
    ADD COLUMN IF NOT EXISTS error_message TEXT,
    ADD COLUMN IF NOT EXISTS cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS attempt_count SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS max_attempts SMALLINT NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS worker_id TEXT,
    ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS heartbeat_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
  ALTER TABLE public.sociality_video_workers
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'idle',
    ADD COLUMN IF NOT EXISTS current_job_id TEXT,
    ADD COLUMN IF NOT EXISTS version TEXT NOT NULL DEFAULT 'v62',
    ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS details JSONB NOT NULL DEFAULT '{}'::jsonb;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_user_identity_badges' AND column_name='user_id')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_user_identity_badges' AND column_name='badge_key') THEN
    RAISE EXCEPTION 'SOCIALITY V62 cannot reconcile sociality_user_identity_badges: required user_id/badge_key columns are missing.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_profile_field_privacy' AND column_name='user_id') THEN
    RAISE EXCEPTION 'SOCIALITY V62 cannot reconcile sociality_profile_field_privacy: required user_id column is missing.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_post_saves' AND column_name='user_id')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_post_saves' AND column_name='post_id') THEN
    RAISE EXCEPTION 'SOCIALITY V62 cannot reconcile sociality_post_saves: required user_id/post_id columns are missing.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_post_shares' AND column_name='user_id')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_post_shares' AND column_name='post_id') THEN
    RAISE EXCEPTION 'SOCIALITY V62 cannot reconcile sociality_post_shares: required user_id/post_id columns are missing.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_close_friends' AND column_name='owner_id')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_close_friends' AND column_name='friend_id') THEN
    RAISE EXCEPTION 'SOCIALITY V62 cannot reconcile sociality_close_friends: required owner_id/friend_id columns are missing.';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS sociality_identity_badges_user_v62_idx
  ON public.sociality_user_identity_badges(user_id, granted_at DESC);
CREATE INDEX IF NOT EXISTS sociality_profile_field_privacy_user_v62_idx
  ON public.sociality_profile_field_privacy(user_id, field_key);
CREATE INDEX IF NOT EXISTS sociality_post_saves_user_v62_idx
  ON public.sociality_post_saves(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_post_shares_post_v62_idx
  ON public.sociality_post_shares(post_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_close_friends_friend_v62_idx
  ON public.sociality_close_friends(friend_id, owner_id);
CREATE INDEX IF NOT EXISTS sociality_video_jobs_status_created_v62_idx
  ON public.sociality_video_jobs(status, created_at ASC);
CREATE INDEX IF NOT EXISTS sociality_video_jobs_media_created_v62_idx
  ON public.sociality_video_jobs(media_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_video_variants_media_v62_idx
  ON public.sociality_video_variants(media_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_posts_deleted_at_v62_idx
  ON public.sociality_posts(deleted_at DESC) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS sociality_posts_feed_cursor_v62_idx
  ON public.sociality_posts(created_at DESC, id DESC)
  WHERE status='published' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS sociality_post_media_post_v62_idx
  ON public.sociality_post_media(post_id, position, created_at);

COMMIT;
