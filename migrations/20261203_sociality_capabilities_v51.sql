-- SOCIALITY V51 — ALGO native foundation metadata + messaging requests + privacy + creator tools.
-- Additive/replay-safe. No existing users, posts, conversations or media are removed.
BEGIN;

DO $$
DECLARE
  v_user_type TEXT;
  v_conversation_type TEXT;
  v_post_type TEXT;
  v_media_type TEXT;
  v_comment_type TEXT;
BEGIN
  IF to_regclass('public.sociality_users') IS NULL
     OR to_regclass('public.sociality_conversations') IS NULL
     OR to_regclass('public.sociality_conversation_members') IS NULL
     OR to_regclass('public.sociality_messages') IS NULL
     OR to_regclass('public.sociality_posts') IS NULL
     OR to_regclass('public.sociality_post_media') IS NULL
     OR to_regclass('public.sociality_comments') IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V51 prerequisites missing: users, conversations, members, messages, posts and post_media must exist.';
  END IF;

  SELECT format_type(a.atttypid, a.atttypmod) INTO v_user_type
    FROM pg_attribute a WHERE a.attrelid='public.sociality_users'::regclass
      AND a.attname='id' AND a.attnum>0 AND NOT a.attisdropped;
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_conversation_type
    FROM pg_attribute a WHERE a.attrelid='public.sociality_conversations'::regclass
      AND a.attname='id' AND a.attnum>0 AND NOT a.attisdropped;
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_post_type
    FROM pg_attribute a WHERE a.attrelid='public.sociality_posts'::regclass
      AND a.attname='id' AND a.attnum>0 AND NOT a.attisdropped;
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_media_type
    FROM pg_attribute a WHERE a.attrelid='public.sociality_post_media'::regclass
      AND a.attname='id' AND a.attnum>0 AND NOT a.attisdropped;
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_comment_type
    FROM pg_attribute a WHERE a.attrelid='public.sociality_comments'::regclass
      AND a.attname='id' AND a.attnum>0 AND NOT a.attisdropped;

  IF v_user_type IS NULL OR v_conversation_type IS NULL OR v_post_type IS NULL OR v_media_type IS NULL OR v_comment_type IS NULL THEN
    RAISE EXCEPTION 'SOCIALITY V51 could not resolve identifier types from the existing schema.';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_user_blocks (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      blocked_user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY(user_id, blocked_user_id),
      CHECK(user_id <> blocked_user_id)
    )
  $ddl$, v_user_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_message_requests (
      id UUID PRIMARY KEY,
      conversation_id %1$s NOT NULL UNIQUE REFERENCES public.sociality_conversations(id) ON DELETE CASCADE,
      requester_id %2$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      recipient_id %2$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','refused','ignored','blocked')),
      initial_message_limit SMALLINT NOT NULL DEFAULT 3 CHECK (initial_message_limit=3),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      responded_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (requester_id <> recipient_id)
    )
  $ddl$, v_conversation_type, v_user_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_profile_field_privacy (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      field_key TEXT NOT NULL,
      visibility TEXT NOT NULL CHECK (visibility IN ('public','followers','friends','private')),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, field_key)
    )
  $ddl$, v_user_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_message_request_reports (
      id UUID PRIMARY KEY,
      request_id UUID NOT NULL REFERENCES public.sociality_message_requests(id) ON DELETE CASCADE,
      reporter_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 8 AND 800),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(request_id, reporter_id)
    )
  $ddl$, v_user_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_user_messaging_preferences (
      user_id %1$s PRIMARY KEY REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      allow_from TEXT NOT NULL DEFAULT 'everyone' CHECK (allow_from IN ('everyone','followers','friends','nobody')),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, v_user_type);


  EXECUTE format('ALTER TABLE public.sociality_comments ADD COLUMN IF NOT EXISTS parent_comment_id %s', v_comment_type);
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sociality_comments_parent_fk' AND conrelid='public.sociality_comments'::regclass) THEN
    ALTER TABLE public.sociality_comments ADD CONSTRAINT sociality_comments_parent_fk
      FOREIGN KEY (parent_comment_id) REFERENCES public.sociality_comments(id) ON DELETE CASCADE;
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_algo_user_memory (
      id UUID PRIMARY KEY,
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      memory_text VARCHAR(1000) NOT NULL,
      approved BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, v_user_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_post_saves (
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      post_id %2$s NOT NULL REFERENCES public.sociality_posts(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, post_id)
    )
  $ddl$, v_user_type, v_post_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_post_shares (
      id UUID PRIMARY KEY,
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      post_id %2$s NOT NULL REFERENCES public.sociality_posts(id) ON DELETE CASCADE,
      share_target TEXT NOT NULL DEFAULT 'copy_link' CHECK (share_target IN ('copy_link','native_share','message')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, v_user_type, v_post_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_media_export_jobs (
      id UUID PRIMARY KEY,
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      post_id %2$s NOT NULL REFERENCES public.sociality_posts(id) ON DELETE CASCADE,
      media_id %3$s NOT NULL REFERENCES public.sociality_post_media(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','completed','failed','cancelled')),
      watermark BOOLEAN NOT NULL DEFAULT TRUE,
      object_key TEXT,
      size_bytes BIGINT NOT NULL DEFAULT 0,
      error_code TEXT,
      error_message TEXT,
      attempt_count SMALLINT NOT NULL DEFAULT 0,
      worker_id TEXT,
      heartbeat_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      completed_at TIMESTAMPTZ
    )
  $ddl$, v_user_type, v_post_type, v_media_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_ad_campaigns (
      id UUID PRIMARY KEY,
      owner_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      name VARCHAR(100) NOT NULL,
      objective TEXT NOT NULL CHECK (objective IN ('visibility','profile','content','traffic')),
      budget_minor BIGINT NOT NULL DEFAULT 0 CHECK (budget_minor >= 0),
      currency CHAR(3) NOT NULL DEFAULT 'XAF',
      starts_at TIMESTAMPTZ,
      ends_at TIMESTAMPTZ,
      audience JSONB NOT NULL DEFAULT '{}'::jsonb,
      creative JSONB NOT NULL DEFAULT '{}'::jsonb,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_review','active','paused','completed','rejected')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, v_user_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_premium_subscriptions (
      id UUID PRIMARY KEY,
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      plan_key TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('checkout_pending','active','past_due','cancelled','expired','refunded')),
      provider TEXT NOT NULL,
      provider_subscription_id TEXT,
      started_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, v_user_type);
END $$;

ALTER TABLE public.sociality_posts
  ADD COLUMN IF NOT EXISTS download_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS premium_no_watermark_allowed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS sociality_user_blocks_target_idx ON public.sociality_user_blocks(blocked_user_id,user_id);
CREATE INDEX IF NOT EXISTS sociality_message_requests_recipient_idx
  ON public.sociality_message_requests(recipient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_message_requests_requester_idx
  ON public.sociality_message_requests(requester_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS sociality_message_requests_pending_pair_uidx
  ON public.sociality_message_requests(requester_id, recipient_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS sociality_message_request_reports_created_idx
  ON public.sociality_message_request_reports(created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_profile_field_privacy_user_idx
  ON public.sociality_profile_field_privacy(user_id, field_key);
CREATE INDEX IF NOT EXISTS sociality_algo_user_memory_user_idx
  ON public.sociality_algo_user_memory(user_id, updated_at DESC) WHERE approved=TRUE;
CREATE INDEX IF NOT EXISTS sociality_comments_parent_idx ON public.sociality_comments(post_id,parent_comment_id,created_at);
CREATE INDEX IF NOT EXISTS sociality_post_saves_user_idx
  ON public.sociality_post_saves(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_post_shares_post_idx
  ON public.sociality_post_shares(post_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_media_export_jobs_status_idx
  ON public.sociality_media_export_jobs(status, created_at ASC);
CREATE INDEX IF NOT EXISTS sociality_media_export_jobs_user_idx
  ON public.sociality_media_export_jobs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_ad_campaigns_owner_idx
  ON public.sociality_ad_campaigns(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS sociality_premium_subscriptions_user_idx
  ON public.sociality_premium_subscriptions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.sociality_premium_plans (
  plan_key TEXT PRIMARY KEY,
  duration_days INTEGER NOT NULL CHECK (duration_days IN (14,30,180,365)),
  price_minor BIGINT,
  currency CHAR(3) NOT NULL DEFAULT 'XAF',
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.sociality_premium_plans(plan_key,duration_days,price_minor,currency,enabled)
VALUES ('2-weeks',14,NULL,'XAF',FALSE),('1-month',30,NULL,'XAF',FALSE),
       ('6-months',180,NULL,'XAF',FALSE),('1-year',365,NULL,'XAF',FALSE)
ON CONFLICT (plan_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.sociality_algo_model_registry (
  model_key TEXT PRIMARY KEY,
  model_version TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('architecture_only','training','evaluation','ready','disabled')),
  parameter_count BIGINT,
  checkpoint_ref TEXT,
  training_step BIGINT NOT NULL DEFAULT 0,
  validation_loss DOUBLE PRECISION,
  validation_perplexity DOUBLE PRECISION,
  model_card JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.sociality_algo_model_registry(model_key,model_version,state,model_card)
VALUES ('foundation','0.1.0-foundation','architecture_only',
  '{"architecture":"decoder-only Transformer","tokenizer":"algo-byte-v1","trained":false,"external_inference_provider":false}'::jsonb)
ON CONFLICT (model_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.sociality_capabilities_migration_ledger (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  description TEXT NOT NULL
);
INSERT INTO public.sociality_capabilities_migration_ledger(version,description)
VALUES ('V51_CAPABILITIES','ALGO foundation, message requests, profile privacy, creator export and business groundwork')
ON CONFLICT (version) DO NOTHING;

COMMENT ON COLUMN public.sociality_comments.parent_comment_id IS 'Optional direct reply target; replies are limited to one level by the API.';
COMMENT ON TABLE public.sociality_message_requests IS 'Direct-message requests. The initial sender is limited to three messages until acceptance.';
COMMENT ON TABLE public.sociality_profile_field_privacy IS 'Per-field profile visibility enforced by server APIs.';
COMMENT ON TABLE public.sociality_algo_user_memory IS 'Only memory entries explicitly saved by the account owner; never auto-trained.';
COMMENT ON TABLE public.sociality_media_export_jobs IS 'Asynchronous media exports. Original source objects are not modified.';
COMMENT ON TABLE public.sociality_ad_campaigns IS 'Campaign preparation only until serving, policy checks and billing are configured.';
COMMENT ON TABLE public.sociality_premium_plans IS 'Subscription plan durations. Disabled until a payment provider and price are configured.';

COMMIT;
