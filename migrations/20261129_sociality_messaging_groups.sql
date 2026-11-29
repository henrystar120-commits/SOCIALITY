-- SOCIALITY V30: persist group conversation metadata and support indexed message history.
-- Additive only: no existing rows or messages are deleted.

ALTER TABLE sociality_conversations
  ADD COLUMN IF NOT EXISTS name VARCHAR(40),
  ADD COLUMN IF NOT EXISTS description VARCHAR(140),
  ADD COLUMN IF NOT EXISTS visibility VARCHAR(24) NOT NULL DEFAULT 'private',
  ADD COLUMN IF NOT EXISTS created_by TEXT;

-- Some older installations may have declared conversation_type as an enum.
-- Extend it only when that is the actual column type; leave text/varchar schemas alone.
DO $$
DECLARE
  v_type_kind "char";
  v_type_schema text;
  v_type_name text;
BEGIN
  SELECT t.typtype, n.nspname, t.typname
    INTO v_type_kind, v_type_schema, v_type_name
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_type t ON t.oid = a.atttypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
   WHERE c.oid = to_regclass('sociality_conversations')
     AND a.attname = 'conversation_type'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  IF v_type_kind = 'e' THEN
    EXECUTE format('ALTER TYPE %I.%I ADD VALUE IF NOT EXISTS %L', v_type_schema, v_type_name, 'group');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS sociality_conversation_members_user_conversation_idx
  ON sociality_conversation_members (user_id, conversation_id);

-- Some older installations may have declared conversation_type as an enum.
-- Extend it only when that is the actual column type; leave text/varchar schemas alone.
DO $$
DECLARE
  v_type_kind "char";
  v_type_schema text;
  v_type_name text;
BEGIN
  SELECT t.typtype, n.nspname, t.typname
    INTO v_type_kind, v_type_schema, v_type_name
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_type t ON t.oid = a.atttypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
   WHERE c.oid = to_regclass('sociality_conversations')
     AND a.attname = 'conversation_type'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  IF v_type_kind = 'e' THEN
    EXECUTE format('ALTER TYPE %I.%I ADD VALUE IF NOT EXISTS %L', v_type_schema, v_type_name, 'group');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS sociality_messages_conversation_created_idx
  ON sociality_messages (conversation_id, created_at, id);
