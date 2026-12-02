-- Compliance + Fanvue Experiences patch (no Checkout Links).
-- Zero PII / government-ID retention: store only age_verified + age_verification_provider
-- (never ID document images, numbers, or raw KYC payloads).

-- ViewerSession: Fanvue user linkage + provider rename
ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS fanvue_user_uuid UUID;

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS age_verification_provider TEXT
  CHECK (
    age_verification_provider IS NULL
    OR age_verification_provider IN ('fanvue', 'manual_stub')
  );

-- Migrate legacy column if present, then drop it.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'viewer_sessions' AND column_name = 'age_verified_via'
  ) THEN
    EXECUTE $m$
      UPDATE viewer_sessions
      SET age_verification_provider = age_verified_via
      WHERE age_verification_provider IS NULL
        AND age_verified_via IS NOT NULL
    $m$;
    ALTER TABLE viewer_sessions DROP COLUMN age_verified_via;
  END IF;
END $$;

-- Episodes: Experiences + post UUIDs replace Checkout Link URLs
ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS fanvue_post_uuid UUID;

ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS fanvue_experience_uuid UUID;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'story_episodes' AND column_name = 'fanvue_checkout_url'
  ) THEN
    ALTER TABLE story_episodes DROP COLUMN fanvue_checkout_url;
  END IF;
END $$;

-- Idempotent webhook delivery log (grant/revoke keyed by event id)
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('fanvue', 'nowpayments')),
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  action TEXT CHECK (action IN ('grant', 'revoke', 'ignore', 'probe')),
  external_ref TEXT,
  session_id UUID REFERENCES viewer_sessions (id),
  raw_summary JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS webhook_events_source_type_idx
  ON webhook_events (source, event_type);

CREATE INDEX IF NOT EXISTS entitlements_session_sku_idx
  ON entitlements (session_id, product_sku);

-- Soft-revoke support on entitlements
ALTER TABLE entitlements
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;

ALTER TABLE entitlements
  ADD COLUMN IF NOT EXISTS revoke_reason TEXT;
