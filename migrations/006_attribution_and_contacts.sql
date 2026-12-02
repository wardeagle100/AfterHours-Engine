-- Attribution + post-unlock contact fields on viewer_sessions.

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS referred_by_code TEXT;

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS utm_source TEXT;

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS contact_email TEXT;

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS telegram_handle TEXT;

CREATE INDEX IF NOT EXISTS idx_sessions_referral
  ON viewer_sessions (referred_by_code)
  WHERE referred_by_code IS NOT NULL;
