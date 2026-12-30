-- Stripe recurring subscription ("Become More Than Friends" — Room 412 Key):
-- order/renewal ledger, webhook dedupe, and entitlements source allow-list.
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS stripe_orders (
  -- Stripe checkout.session id (cs_...) or renewal invoice id (in_...)
  order_id TEXT PRIMARY KEY,
  session_id UUID,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  amount_cents INTEGER,
  status TEXT NOT NULL CHECK (status IN ('paid', 'refunded', 'canceled')),
  turns_granted INTEGER NOT NULL DEFAULT 0 CHECK (turns_granted >= 0),
  paid_at TIMESTAMPTZ,
  granted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS stripe_orders_session_idx
  ON stripe_orders (session_id);

CREATE INDEX IF NOT EXISTS stripe_orders_subscription_idx
  ON stripe_orders (stripe_subscription_id);

CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  order_id TEXT,
  action TEXT NOT NULL DEFAULT 'ignore'
    CHECK (action IN ('grant', 'revoke', 'ignore', 'ping')),
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE entitlements
  DROP CONSTRAINT IF EXISTS entitlements_source_check;
ALTER TABLE entitlements
  ADD CONSTRAINT entitlements_source_check
  CHECK (source IN ('fanvue', 'nowpayments', '2fans', 'stripe'));
