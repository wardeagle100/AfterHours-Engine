-- 2fans guest card checkout: order ledger, webhook dedupe, funnel/entitlement allow-lists.
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS twofans_orders (
  order_id TEXT PRIMARY KEY,
  -- NULL only for refund tombstones that arrived without a mappable externalRef.
  session_id UUID,
  external_ref TEXT,
  product_id TEXT,
  amount_cents INTEGER,
  status TEXT NOT NULL CHECK (status IN ('paid', 'refunded', 'charged_back')),
  turns_granted INTEGER NOT NULL DEFAULT 0 CHECK (turns_granted >= 0),
  paid_at TIMESTAMPTZ,
  granted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS twofans_orders_session_idx
  ON twofans_orders (session_id);

-- One row per delivered webhook (2fans-Event-Id); primary key = dedupe.
CREATE TABLE IF NOT EXISTS twofans_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  order_id TEXT,
  action TEXT NOT NULL DEFAULT 'ignore'
    CHECK (action IN ('grant', 'revoke', 'ignore', 'ping')),
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- checkout_initiated is logged server-side when a visitor is sent to 2fans.
ALTER TABLE funnel_events
  DROP CONSTRAINT IF EXISTS funnel_events_event_name_check;
ALTER TABLE funnel_events
  ADD CONSTRAINT funnel_events_event_name_check
  CHECK (event_name IN (
    'name_preview_played',
    'ep1_choice_clicked',
    'turn_3_paywall_hit',
    'checkout_initiated',
    'checkout_completed'
  ));

-- 2fans unlocks are mirrored into entitlements (source '2fans', external_ref = orderId).
ALTER TABLE entitlements
  DROP CONSTRAINT IF EXISTS entitlements_source_check;
ALTER TABLE entitlements
  ADD CONSTRAINT entitlements_source_check
  CHECK (source IN ('fanvue', 'nowpayments', '2fans'));
