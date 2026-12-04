-- SOCIALITY V57 — repair the feed read dependency without deleting user data.
-- The /api/posts GET route calls getProfilePrivacyContexts(), which reads
-- public.sociality_profile_field_privacy. V56 did not guarantee this V51 table.
-- This migration is replay-safe and derives the FK type from sociality_users.id.

BEGIN;

DO $$
DECLARE
  user_id_type TEXT;
BEGIN
  IF to_regclass('public.sociality_users') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V57 prerequisite missing: public.sociality_users';
  END IF;

  SELECT format_type(a.atttypid, a.atttypmod)
    INTO user_id_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.sociality_users'::regclass
     AND a.attname = 'id'
     AND NOT a.attisdropped;

  IF user_id_type IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V57 cannot determine the type of sociality_users.id';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_profile_field_privacy (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      field_key TEXT NOT NULL,
      visibility TEXT NOT NULL CHECK (visibility IN ('public','followers','friends','private')),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, field_key)
    )
  $ddl$, user_id_type);
END $$;

CREATE INDEX IF NOT EXISTS sociality_profile_field_privacy_user_idx
  ON public.sociality_profile_field_privacy(user_id, field_key);

COMMIT;
