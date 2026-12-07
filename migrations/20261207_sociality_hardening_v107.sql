-- SOCIALITY V107: additive production hardening.
-- Run once on the same Neon production branch used by Vercel.
-- No account, post, message, or media rows are deleted or rewritten.
BEGIN;

CREATE TABLE IF NOT EXISTS public.sociality_auth_rate_limits (
  action text NOT NULL,
  scope_hash char(64) NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  reset_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (action, scope_hash)
);

CREATE INDEX IF NOT EXISTS sociality_auth_rate_limits_reset_v107_idx
  ON public.sociality_auth_rate_limits (reset_at);


-- Repair the V49 Beta feedback storage in an additive/replay-safe manner.
-- The dashboard's core feedback data must remain available even when the
-- optional V48 video-job worker schema is absent.
CREATE TABLE IF NOT EXISTS public.sociality_beta_feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('bug','video','connection','display','idea','other')),
  impact TEXT NOT NULL DEFAULT 'normal' CHECK (impact IN ('normal','blocking')),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 10 AND 3000),
  app_version TEXT NOT NULL DEFAULT 'SOCIALITY BETA',
  page_path TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','resolved','closed')),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Repair partial V49 installations without dropping or rewriting existing rows.
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS impact TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS message TEXT;
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS app_version TEXT NOT NULL DEFAULT 'SOCIALITY BETA';
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS page_path TEXT;
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'new';
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- A partially-created V49 table may have gained id without a primary key or
-- may contain legacy NULL/duplicate identifiers. Repair identifiers only;
-- feedback content and ownership fields are never rewritten.
UPDATE public.sociality_beta_feedback
   SET id = gen_random_uuid()::text
 WHERE id IS NULL OR btrim(id) = '';
WITH duplicate_ids AS (
  SELECT ctid, row_number() OVER (PARTITION BY id ORDER BY created_at NULLS LAST, ctid) AS ordinal
    FROM public.sociality_beta_feedback
)
UPDATE public.sociality_beta_feedback AS feedback
   SET id = gen_random_uuid()::text
  FROM duplicate_ids
 WHERE feedback.ctid = duplicate_ids.ctid
   AND duplicate_ids.ordinal > 1;
ALTER TABLE public.sociality_beta_feedback ALTER COLUMN id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sociality_beta_feedback_id_v107_uidx
  ON public.sociality_beta_feedback (id);

CREATE INDEX IF NOT EXISTS sociality_beta_feedback_created_idx
  ON public.sociality_beta_feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_beta_feedback_status_idx
  ON public.sociality_beta_feedback (status, impact, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_beta_feedback_user_idx
  ON public.sociality_beta_feedback (user_id, created_at DESC);

-- Remove only expired limiter buckets. This table contains HMAC digests, not IPs or usernames.
DELETE FROM public.sociality_auth_rate_limits
 WHERE reset_at < NOW() - INTERVAL '7 days';

-- Indexes are created only when their source relations/columns exist.
DO $$
BEGIN
  IF to_regclass('public.sociality_users') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_users' AND column_name='username') THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_users_username_lower_v107_idx ON public.sociality_users (LOWER(username))';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_users' AND column_name='email') THEN
      EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_users_email_lower_v107_idx ON public.sociality_users (LOWER(email)) WHERE email IS NOT NULL';
    END IF;
  END IF;

  IF to_regclass('public.sociality_users') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_users' AND column_name='id') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_users_id_text_v107_idx ON public.sociality_users ((id::text))';
  END IF;

  IF to_regclass('public.sociality_sessions') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_sessions' AND column_name='expires_at') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_sessions_expires_v107_idx ON public.sociality_sessions (expires_at)';
  END IF;

  IF to_regclass('public.sociality_sessions') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_sessions' AND column_name='user_id') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_sessions_user_text_v107_idx ON public.sociality_sessions ((user_id::text))';
  END IF;

  IF to_regclass('public.sociality_posts') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_posts' AND column_name='author_id') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_posts_author_text_v107_idx ON public.sociality_posts ((author_id::text))';
  END IF;

  IF to_regclass('public.sociality_follows') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_follows' AND column_name='follower_id') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_follows_follower_text_v107_idx ON public.sociality_follows ((follower_id::text))';
  END IF;
  IF to_regclass('public.sociality_follows') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_follows' AND column_name='following_id') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS sociality_follows_following_text_v107_idx ON public.sociality_follows ((following_id::text))';
  END IF;
END $$;

COMMIT;
