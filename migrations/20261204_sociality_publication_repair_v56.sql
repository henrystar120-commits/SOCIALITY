-- SOCIALITY V56 — publication photo/vidéo : schéma minimal cohérent.
-- Additif et rejouable. Ne supprime ni ne réécrit aucune publication ou aucun média.
-- Pré-requis : V38 (sociality_post_media) et les tables métier SOCIALITY existantes.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.sociality_posts') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V56 prerequisite missing: public.sociality_posts (appliquer les migrations de base avant V56).';
  END IF;
  IF to_regclass('public.sociality_post_media') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V56 prerequisite missing: public.sociality_post_media (appliquer V38 avant V56).';
  END IF;
  IF to_regclass('public.sociality_users') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V56 prerequisite missing: public.sociality_users.';
  END IF;
END $$;

-- Required by feed, media publication, download permissions and creator exports.
ALTER TABLE public.sociality_posts
  ADD COLUMN IF NOT EXISTS download_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS premium_no_watermark_allowed BOOLEAN NOT NULL DEFAULT FALSE;

-- Required by video publication and the durable ALGO/FFmpeg queue.
ALTER TABLE public.sociality_post_media
  ADD COLUMN IF NOT EXISTS processing_status TEXT NOT NULL DEFAULT 'not_requested',
  ADD COLUMN IF NOT EXISTS source_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS active_video_job_id TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid='public.sociality_post_media'::regclass
       AND conname='sociality_post_media_v48_processing_status_chk'
  ) THEN
    ALTER TABLE public.sociality_post_media
      ADD CONSTRAINT sociality_post_media_v48_processing_status_chk
      CHECK (processing_status IN ('not_requested','queued','processing','ready','failed','cancelled')) NOT VALID;
  END IF;
END $$;

-- Keep the same text identifiers used by V38/V48 and the existing upload routes.
CREATE TABLE IF NOT EXISTS public.sociality_video_jobs (
  id TEXT PRIMARY KEY,
  media_id TEXT NOT NULL REFERENCES public.sociality_post_media(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('standard','premium')),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','processing','completed','failed','cancelled')),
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

CREATE UNIQUE INDEX IF NOT EXISTS sociality_video_jobs_one_active_media_v48_idx
  ON public.sociality_video_jobs(media_id)
  WHERE status IN ('queued','processing');
CREATE INDEX IF NOT EXISTS sociality_video_jobs_status_created_v48_idx
  ON public.sociality_video_jobs(status, created_at ASC);
CREATE INDEX IF NOT EXISTS sociality_video_jobs_owner_created_v48_idx
  ON public.sociality_video_jobs(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_video_jobs_media_created_v48_idx
  ON public.sociality_video_jobs(media_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sociality_video_settings (
  settings_key TEXT PRIMARY KEY,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.sociality_video_settings(settings_key, settings)
VALUES ('engine', '{"enabled":true,"premiumEnabled":true,"maxOutputHeight":2160,"segmentSeconds":6,"maxAttempts":3}'::jsonb)
ON CONFLICT (settings_key) DO NOTHING;

-- Complete the V48 support tables as well: workers, HLS variants and audit.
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
CREATE INDEX IF NOT EXISTS sociality_video_variants_media_v48_idx
  ON public.sociality_video_variants(media_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sociality_video_workers (
  worker_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','processing','stopping','error')),
  current_job_id TEXT,
  version TEXT NOT NULL DEFAULT 'v48',
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS public.sociality_admin_audit (
  id BIGSERIAL PRIMARY KEY,
  actor_id TEXT,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  before_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  after_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  result TEXT NOT NULL DEFAULT 'success' CHECK (result IN ('success','failure')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sociality_admin_audit_created_v48_idx
  ON public.sociality_admin_audit(created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_admin_audit_actor_v48_idx
  ON public.sociality_admin_audit(actor_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.sociality_admin_audit_immutable_v48()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'SOCIALITY admin audit rows are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS sociality_admin_audit_immutable_v48_trg ON public.sociality_admin_audit;
CREATE TRIGGER sociality_admin_audit_immutable_v48_trg
  BEFORE UPDATE OR DELETE ON public.sociality_admin_audit
  FOR EACH ROW EXECUTE FUNCTION public.sociality_admin_audit_immutable_v48();

COMMENT ON COLUMN public.sociality_posts.download_allowed IS
  'Creator-controlled permission for viewers to download this publication.';
COMMENT ON COLUMN public.sociality_posts.premium_no_watermark_allowed IS
  'Creator-controlled permission for eligible Premium exports without a watermark.';
COMMENT ON TABLE public.sociality_video_jobs IS
  'Durable video processing queue. The original media object is never overwritten.';

COMMIT;
