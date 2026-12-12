-- 3-turn tease meters + optional funnel event log (no PII).
-- Soft-add columns so Production without migrate still runs on scaffold memory.

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS tease_granted BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS current_node_id TEXT;

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS flags JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS phonetic_key TEXT;

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS tts_spelling TEXT;

-- Opaque funnel events for later CAPI — never store email/name/phone.
CREATE TABLE IF NOT EXISTS funnel_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name TEXT NOT NULL CHECK (
    event_name IN (
      'name_preview_played',
      'ep1_choice_clicked',
      'turn_3_paywall_hit',
      'checkout_completed'
    )
  ),
  session_key TEXT,
  choice_id TEXT,
  sku TEXT,
  rail TEXT,
  source TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS funnel_events_name_created_idx
  ON funnel_events (event_name, created_at DESC);

CREATE INDEX IF NOT EXISTS funnel_events_session_key_idx
  ON funnel_events (session_key)
  WHERE session_key IS NOT NULL;
