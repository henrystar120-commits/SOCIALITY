-- SOCIALITY V69 — real account privacy, follow requests and moderation.
-- Additive and replay-safe. Does not delete user content or account data.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.sociality_users') IS NULL
     OR to_regclass('public.sociality_sessions') IS NULL
     OR to_regclass('public.sociality_posts') IS NULL
     OR to_regclass('public.sociality_follows') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V69 prerequisites missing: users, sessions, posts and follows are required.';
  END IF;
END $$;

ALTER TABLE public.sociality_users
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS suspended_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF to_regclass('public.sociality_comments') IS NOT NULL THEN
    ALTER TABLE public.sociality_comments
      ADD COLUMN IF NOT EXISTS moderation_hidden BOOLEAN NOT NULL DEFAULT FALSE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.sociality_follow_requests (
  id UUID PRIMARY KEY,
  requester_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  CHECK (requester_id <> recipient_id),
  UNIQUE (requester_id, recipient_id)
);
CREATE INDEX IF NOT EXISTS sociality_follow_requests_recipient_v69_idx
  ON public.sociality_follow_requests(recipient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_follow_requests_requester_v69_idx
  ON public.sociality_follow_requests(requester_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sociality_reports (
  id UUID PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('account','post','video','reel','comment')),
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewing','resolved','dismissed')),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  resolution_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (char_length(reason) BETWEEN 3 AND 80),
  CHECK (char_length(details) <= 1200)
);
CREATE INDEX IF NOT EXISTS sociality_reports_status_created_v69_idx
  ON public.sociality_reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_reports_target_v69_idx
  ON public.sociality_reports(target_type, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_reports_reporter_v69_idx
  ON public.sociality_reports(reporter_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sociality_moderation_sanctions (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('suspend','ban','restore')),
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  revoked_by TEXT,
  revoked_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS sociality_moderation_sanctions_user_v69_idx
  ON public.sociality_moderation_sanctions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_moderation_sanctions_active_v69_idx
  ON public.sociality_moderation_sanctions(user_id, expires_at DESC)
  WHERE revoked_at IS NULL;

COMMENT ON COLUMN public.sociality_users.is_private IS
  'Private profile gate. Content and media visibility is enforced server-side against accepted follows.';
COMMENT ON COLUMN public.sociality_users.suspended_until IS
  'End date for temporary account suspension. Expired suspensions are restored by authentication.';
COMMENT ON COLUMN public.sociality_users.onboarding_completed_at IS
  'Server-owned completion marker for the first SOCIALITY onboarding flow, shared across devices.';
COMMENT ON TABLE public.sociality_reports IS
  'User-submitted reports for SOCIALITY moderation. Reports are not visible to the reported account.';
COMMENT ON TABLE public.sociality_moderation_sanctions IS
  'Append-only sanction history. Current enforcement is reflected in sociality_users.status.';

COMMIT;
