-- SOCIALITY V41 — Sociality Identity System (SIS)
-- Additive, replay-safe. Public identity markers never grant authorization rights.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.sociality_users') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V41 prerequisite missing: public.sociality_users';
  END IF;
END $$;

ALTER TABLE public.sociality_users
  ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'personal',
  ADD COLUMN IF NOT EXISTS subscription_tier TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS identity_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.sociality_users'::regclass AND conname = 'sociality_users_account_type_v41_chk') THEN
    ALTER TABLE public.sociality_users
      ADD CONSTRAINT sociality_users_account_type_v41_chk
      CHECK (account_type IN ('personal','creator','artist','professional','business','advertiser','media','organization','institution','public_figure','official'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.sociality_users'::regclass AND conname = 'sociality_users_subscription_tier_v41_chk') THEN
    ALTER TABLE public.sociality_users
      ADD CONSTRAINT sociality_users_subscription_tier_v41_chk
      CHECK (subscription_tier IN ('free','premium','creator_premium','business_premium','advertiser_premium','creator_elite'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.sociality_users'::regclass AND conname = 'sociality_users_verification_status_v41_chk') THEN
    ALTER TABLE public.sociality_users
      ADD CONSTRAINT sociality_users_verification_status_v41_chk
      CHECK (verification_status IN ('none','verified'));
  END IF;
END $$;

-- Use the exact identifier type already deployed by the existing SOCIALITY schema.
-- Some historical installations use TEXT while others may use UUID; avoid a type-mismatch
-- failure and preserve referential integrity in either case.
DO $$
DECLARE
  sociality_user_id_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod)
    INTO sociality_user_id_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.sociality_users'::regclass
     AND a.attname = 'id'
     AND NOT a.attisdropped;

  IF sociality_user_id_type IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V41 cannot determine the type of sociality_users.id';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_user_identity_badges (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      badge_key TEXT NOT NULL CHECK (badge_key IN (
        'founder','cofounder','tester','tester_premium','ambassador','partner','official','verified'
      )),
      granted_by %1$s REFERENCES public.sociality_users(id) ON DELETE SET NULL,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ,
      note TEXT CHECK (note IS NULL OR char_length(note) <= 240),
      PRIMARY KEY (user_id, badge_key)
    )
  $ddl$, sociality_user_id_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_identity_audit (
      id BIGSERIAL PRIMARY KEY,
      actor_id %1$s REFERENCES public.sociality_users(id) ON DELETE SET NULL,
      target_user_id %1$s REFERENCES public.sociality_users(id) ON DELETE SET NULL,
      action TEXT NOT NULL CHECK (action IN ('identity_updated','badge_granted','badge_revoked','bootstrap_owner')),
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, sociality_user_id_type);
END $$;

CREATE INDEX IF NOT EXISTS sociality_identity_badges_user_idx
  ON public.sociality_user_identity_badges(user_id, granted_at DESC);
CREATE INDEX IF NOT EXISTS sociality_identity_badges_active_idx
  ON public.sociality_user_identity_badges(user_id, expires_at);
CREATE INDEX IF NOT EXISTS sociality_identity_audit_target_idx
  ON public.sociality_identity_audit(target_user_id, created_at DESC);

COMMENT ON COLUMN public.sociality_users.account_type IS
  'Public account classification (SIS). This is not an authorization role.';
COMMENT ON COLUMN public.sociality_users.subscription_tier IS
  'SOCIALITY product tier. Payment entitlements must be confirmed server-side by the billing system.';
COMMENT ON COLUMN public.sociality_users.verification_status IS
  'Public verification state; independent from administrative role and moderation status.';
COMMENT ON TABLE public.sociality_user_identity_badges IS
  'Server-assigned public identity recognitions. Never grants admin permissions.';
COMMENT ON TABLE public.sociality_identity_audit IS
  'Audit trail for server-side SOCIALITY identity and badge assignments.';

COMMIT;
