-- SOCIALITY UNIFIED BETA V50
-- Additive and replay-safe: adds the student account classification without
-- changing authorization roles, subscriptions, privacy or existing records.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.sociality_users') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V50 prerequisite missing: public.sociality_users';
  END IF;
END $$;

-- Reuse the constraint identity from SIS V41 so an accidental replay of the
-- V41 migration will not create a second, narrower account-type constraint.
ALTER TABLE public.sociality_users
  DROP CONSTRAINT IF EXISTS sociality_users_account_type_v41_chk;
ALTER TABLE public.sociality_users
  ADD CONSTRAINT sociality_users_account_type_v41_chk
  CHECK (account_type IN (
    'personal','creator','artist','professional','business','advertiser',
    'media','organization','institution','student','public_figure','official'
  ));

COMMENT ON COLUMN public.sociality_users.account_type IS
  'Public account classification (SIS). Privacy and authorization are separate concerns.';

COMMIT;
