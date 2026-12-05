-- SOCIALITY V70 — compatibility column for message attachments.
-- Additive only. Existing media_id values and their data type are preserved.
BEGIN;
DO $$
BEGIN
  IF to_regclass('public.sociality_messages') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V70 prerequisite missing: public.sociality_messages';
  END IF;
END $$;
ALTER TABLE public.sociality_messages ADD COLUMN IF NOT EXISTS media_id TEXT;
CREATE INDEX IF NOT EXISTS sociality_messages_media_id_v70_idx
  ON public.sociality_messages (media_id) WHERE media_id IS NOT NULL;
COMMIT;
