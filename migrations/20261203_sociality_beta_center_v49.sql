-- SOCIALITY BETA CENTER V49
-- Minimal feedback records; user_id stays TEXT to match the existing SOCIALITY schema.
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

CREATE INDEX IF NOT EXISTS sociality_beta_feedback_created_idx
  ON public.sociality_beta_feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_beta_feedback_status_idx
  ON public.sociality_beta_feedback (status, impact, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_beta_feedback_user_idx
  ON public.sociality_beta_feedback (user_id, created_at DESC);

COMMENT ON TABLE public.sociality_beta_feedback IS
  'Feedback envoyé volontairement par les utilisateurs de SOCIALITY BETA.';
