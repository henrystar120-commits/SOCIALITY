-- SOCIALITY V80 — unified session, messaging, follows and profile repair.
-- Replay-safe and additive. Includes the V79 schema repair so this is the only
-- SQL file that must be pasted for the current V80 code patch.
-- SOCIALITY V79 — production schema repair for messaging, follows and profile reads.
-- Additive / replay-safe. It does not delete or rewrite user content, sessions,
-- messages, follows, posts, media objects, or existing profile privacy settings.
-- Run once in the Neon SQL Editor against the SAME database used by Vercel.

BEGIN;

DO $$
DECLARE
  v_user_type TEXT;
  v_conversation_type TEXT;
BEGIN
  IF to_regclass('public.sociality_users') IS NULL
     OR to_regclass('public.sociality_sessions') IS NULL
     OR to_regclass('public.sociality_follows') IS NULL
     OR to_regclass('public.sociality_conversations') IS NULL
     OR to_regclass('public.sociality_conversation_members') IS NULL
     OR to_regclass('public.sociality_messages') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V79 prerequisites missing: users, sessions, follows, conversations, conversation_members and messages must exist. No changes were committed.';
  END IF;

  SELECT format_type(a.atttypid, a.atttypmod)
    INTO v_user_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.sociality_users'::regclass
     AND a.attname = 'id' AND a.attnum > 0 AND NOT a.attisdropped;

  SELECT format_type(a.atttypid, a.atttypmod)
    INTO v_conversation_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.sociality_conversations'::regclass
     AND a.attname = 'id' AND a.attnum > 0 AND NOT a.attisdropped;

  IF v_user_type IS NULL OR v_conversation_type IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V79 could not determine identifier types. No changes were committed.';
  END IF;

  -- Blocks are required by both follow and direct-message authorization.
  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_user_blocks (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      blocked_user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, blocked_user_id),
      CHECK (user_id <> blocked_user_id)
    )
  $ddl$, v_user_type);

  -- Direct-message requests and message preferences are required by the
  -- current /api/conversations and /api/message-requests implementations.
  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_message_requests (
      id UUID PRIMARY KEY,
      conversation_id %1$s NOT NULL UNIQUE REFERENCES public.sociality_conversations(id) ON DELETE CASCADE,
      requester_id %2$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      recipient_id %2$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','accepted','refused','ignored','blocked')),
      initial_message_limit SMALLINT NOT NULL DEFAULT 3 CHECK (initial_message_limit = 3),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      responded_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (requester_id <> recipient_id)
    )
  $ddl$, v_conversation_type, v_user_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_user_messaging_preferences (
      user_id %1$s PRIMARY KEY REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      allow_from TEXT NOT NULL DEFAULT 'everyone'
        CHECK (allow_from IN ('everyone','followers','friends','nobody')),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, v_user_type);

  -- Per-field profile visibility is consulted by both profile and inbox routes.
  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_profile_field_privacy (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      field_key TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'public'
        CHECK (visibility IN ('public','followers','friends','private')),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, field_key)
    )
  $ddl$, v_user_type);

  -- Keep the identity-badge relation available to session/profile readers.
  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_user_identity_badges (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      badge_key TEXT NOT NULL,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ,
      note TEXT,
      PRIMARY KEY (user_id, badge_key)
    )
  $ddl$, v_user_type);

  -- Ensure existing installations with partially-created tables have the
  -- columns the API schema guards actually inspect.
  EXECUTE format('ALTER TABLE public.sociality_user_blocks ADD COLUMN IF NOT EXISTS user_id %1$s', v_user_type);
  EXECUTE format('ALTER TABLE public.sociality_user_blocks ADD COLUMN IF NOT EXISTS blocked_user_id %1$s', v_user_type);
  ALTER TABLE public.sociality_user_blocks ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

  EXECUTE format('ALTER TABLE public.sociality_message_requests ADD COLUMN IF NOT EXISTS conversation_id %1$s', v_conversation_type);
  EXECUTE format('ALTER TABLE public.sociality_message_requests ADD COLUMN IF NOT EXISTS requester_id %1$s', v_user_type);
  EXECUTE format('ALTER TABLE public.sociality_message_requests ADD COLUMN IF NOT EXISTS recipient_id %1$s', v_user_type);
  ALTER TABLE public.sociality_message_requests
    ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;
  UPDATE public.sociality_message_requests SET id = gen_random_uuid() WHERE id IS NULL;

  EXECUTE format('ALTER TABLE public.sociality_user_messaging_preferences ADD COLUMN IF NOT EXISTS user_id %1$s', v_user_type);
  ALTER TABLE public.sociality_user_messaging_preferences
    ADD COLUMN IF NOT EXISTS allow_from TEXT NOT NULL DEFAULT 'everyone',
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

  EXECUTE format('ALTER TABLE public.sociality_profile_field_privacy ADD COLUMN IF NOT EXISTS user_id %1$s', v_user_type);
  ALTER TABLE public.sociality_profile_field_privacy
    ADD COLUMN IF NOT EXISTS field_key TEXT,
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

  EXECUTE format('ALTER TABLE public.sociality_user_identity_badges ADD COLUMN IF NOT EXISTS user_id %1$s', v_user_type);
  ALTER TABLE public.sociality_user_identity_badges
    ADD COLUMN IF NOT EXISTS badge_key TEXT,
    ADD COLUMN IF NOT EXISTS granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS note TEXT;
END $$;

-- Follow requests were introduced by V69; V57/V62 alone do not create them.
CREATE TABLE IF NOT EXISTS public.sociality_follow_requests (
  id UUID PRIMARY KEY,
  requester_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','accepted','rejected','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  CHECK (requester_id <> recipient_id)
);
ALTER TABLE public.sociality_follow_requests
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS requester_id TEXT,
  ADD COLUMN IF NOT EXISTS recipient_id TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;
UPDATE public.sociality_follow_requests SET id = gen_random_uuid() WHERE id IS NULL;

-- Fields read by current profile, conversation and session APIs.
ALTER TABLE public.sociality_users
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS suspended_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'personal',
  ADD COLUMN IF NOT EXISTS subscription_tier TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS profile_banner_media_id TEXT,
  ADD COLUMN IF NOT EXISTS profile_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_sections JSONB NOT NULL DEFAULT '[{"key":"posts","visible":true},{"key":"highlights","visible":true}]'::jsonb,
  ADD COLUMN IF NOT EXISTS profile_customization JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.sociality_conversations
  ADD COLUMN IF NOT EXISTS conversation_type TEXT NOT NULL DEFAULT 'direct',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS name VARCHAR(40),
  ADD COLUMN IF NOT EXISTS description VARCHAR(140),
  ADD COLUMN IF NOT EXISTS visibility VARCHAR(24) NOT NULL DEFAULT 'private',
  ADD COLUMN IF NOT EXISTS created_by TEXT;

ALTER TABLE public.sociality_messages
  ADD COLUMN IF NOT EXISTS media_id TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- V38/V62 profile queries require these post fields. Existing values remain.
ALTER TABLE public.sociality_posts
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Tout',
  ADD COLUMN IF NOT EXISTS hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS mentions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS location TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS download_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS premium_no_watermark_allowed BOOLEAN NOT NULL DEFAULT FALSE;

-- Some profiles use close-friends visibility in their post query.
CREATE TABLE IF NOT EXISTS public.sociality_close_friends (
  owner_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_id, friend_id),
  CHECK (owner_id <> friend_id)
);

CREATE INDEX IF NOT EXISTS sociality_user_blocks_target_v79_idx
  ON public.sociality_user_blocks(blocked_user_id, user_id);
CREATE INDEX IF NOT EXISTS sociality_message_requests_recipient_v79_idx
  ON public.sociality_message_requests(recipient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_message_requests_requester_v79_idx
  ON public.sociality_message_requests(requester_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_follow_requests_recipient_v79_idx
  ON public.sociality_follow_requests(recipient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_follow_requests_requester_v79_idx
  ON public.sociality_follow_requests(requester_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_profile_field_privacy_user_v79_idx
  ON public.sociality_profile_field_privacy(user_id, field_key);
CREATE INDEX IF NOT EXISTS sociality_conversation_members_user_v79_idx
  ON public.sociality_conversation_members(user_id, conversation_id);
CREATE INDEX IF NOT EXISTS sociality_messages_conversation_created_v79_idx
  ON public.sociality_messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_close_friends_friend_v79_idx
  ON public.sociality_close_friends(friend_id, owner_id);

CREATE TABLE IF NOT EXISTS public.sociality_production_repair_ledger (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  description TEXT NOT NULL
);
INSERT INTO public.sociality_production_repair_ledger(version, description)
VALUES ('V79_PRODUCTION_REPAIR', 'Repairs schema prerequisites for follows, messaging and profile reads')
ON CONFLICT (version) DO NOTHING;

-- Make the referenced request identifier unique before creating the report FK.
-- On normal V51 databases this index may be redundant with the primary key,
-- but it keeps partial legacy tables compatible without deleting rows.
CREATE UNIQUE INDEX IF NOT EXISTS sociality_message_requests_id_v80_uidx
  ON public.sociality_message_requests(id);

-- V80: complete missing messaging-report support from the original V51 schema.
-- Use the actual deployed identifier types so TEXT and UUID installations both work.
DO $$
DECLARE
  v_user_type TEXT;
  v_request_id_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod)
    INTO v_user_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.sociality_users'::regclass
     AND a.attname = 'id' AND a.attnum > 0 AND NOT a.attisdropped;

  SELECT format_type(a.atttypid, a.atttypmod)
    INTO v_request_id_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.sociality_message_requests'::regclass
     AND a.attname = 'id' AND a.attnum > 0 AND NOT a.attisdropped;

  IF v_user_type IS NULL OR v_request_id_type IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V80 cannot determine the deployed user/message-request identifier types. Transaction rolled back.';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_message_request_reports (
      id UUID PRIMARY KEY,
      request_id %1$s NOT NULL REFERENCES public.sociality_message_requests(id) ON DELETE CASCADE,
      reporter_id %2$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 8 AND 800),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(request_id, reporter_id)
    )
  $ddl$, v_request_id_type, v_user_type);
END $$;

CREATE INDEX IF NOT EXISTS sociality_message_request_reports_created_v80_idx
  ON public.sociality_message_request_reports(created_at DESC);

-- Record the unified repair after every DDL statement has succeeded.
INSERT INTO public.sociality_production_repair_ledger(version, description)
VALUES ('V80_SESSION_MESSAGING_FOLLOW_PROFILE_REPAIR',
        'Unifies replay-safe V79 database prerequisites and V51 message-request reports')
ON CONFLICT (version) DO NOTHING;

-- Fail the transaction, rather than silently mark the migration complete, if
-- one of the core relations/columns consumed by the server routes is absent.
DO $$
DECLARE
  v_missing_relations TEXT[];
  v_missing_columns TEXT[];
BEGIN
  SELECT array_agg(name ORDER BY name) INTO v_missing_relations
    FROM unnest(ARRAY[
      'sociality_users','sociality_sessions','sociality_follows',
      'sociality_conversations','sociality_conversation_members','sociality_messages',
      'sociality_user_blocks','sociality_message_requests',
      'sociality_user_messaging_preferences','sociality_follow_requests',
      'sociality_message_request_reports'
    ]) AS required(name)
   WHERE to_regclass('public.' || name) IS NULL;

  SELECT array_agg(required.table_name || '.' || required.column_name ORDER BY required.table_name, required.column_name)
    INTO v_missing_columns
    FROM (VALUES
      ('sociality_users','id'),('sociality_users','username'),('sociality_users','display_name'),('sociality_users','avatar_url'),('sociality_users','status'),
      ('sociality_sessions','user_id'),('sociality_sessions','token_hash'),('sociality_sessions','expires_at'),
      ('sociality_follows','follower_id'),('sociality_follows','following_id'),
      ('sociality_conversations','id'),('sociality_conversations','conversation_type'),('sociality_conversations','created_at'),('sociality_conversations','name'),('sociality_conversations','description'),('sociality_conversations','visibility'),('sociality_conversations','created_by'),
      ('sociality_conversation_members','conversation_id'),('sociality_conversation_members','user_id'),
      ('sociality_messages','id'),('sociality_messages','conversation_id'),('sociality_messages','sender_id'),('sociality_messages','content'),('sociality_messages','media_id'),('sociality_messages','created_at'),
      ('sociality_user_blocks','user_id'),('sociality_user_blocks','blocked_user_id'),
      ('sociality_message_requests','id'),('sociality_message_requests','conversation_id'),('sociality_message_requests','requester_id'),('sociality_message_requests','recipient_id'),('sociality_message_requests','status'),('sociality_message_requests','created_at'),('sociality_message_requests','updated_at'),('sociality_message_requests','responded_at'),
      ('sociality_user_messaging_preferences','user_id'),('sociality_user_messaging_preferences','allow_from'),
      ('sociality_follow_requests','id'),('sociality_follow_requests','requester_id'),('sociality_follow_requests','recipient_id'),('sociality_follow_requests','status'),('sociality_follow_requests','created_at'),('sociality_follow_requests','updated_at'),('sociality_follow_requests','responded_at')
    ) AS required(table_name,column_name)
    LEFT JOIN information_schema.columns actual
      ON actual.table_schema='public'
     AND actual.table_name=required.table_name
     AND actual.column_name=required.column_name
   WHERE actual.column_name IS NULL;

  IF COALESCE(cardinality(v_missing_relations),0) > 0
     OR COALESCE(cardinality(v_missing_columns),0) > 0 THEN
    RAISE EXCEPTION 'SOCIALITY V80 validation failed. Missing relations: %. Missing columns: %. Transaction rolled back.',
      COALESCE(array_to_string(v_missing_relations, ', '), 'none'),
      COALESCE(array_to_string(v_missing_columns, ', '), 'none');
  END IF;
END $$;

COMMIT;
