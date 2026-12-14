-- Server-side 18+ clickwrap is recorded as provider 'clickwrap' (flag only, no PII).
-- Idempotent: safe to re-run.
ALTER TABLE viewer_sessions
  DROP CONSTRAINT IF EXISTS viewer_sessions_age_verification_provider_check;
ALTER TABLE viewer_sessions
  ADD CONSTRAINT viewer_sessions_age_verification_provider_check
  CHECK (
    age_verification_provider IS NULL
    OR age_verification_provider IN ('fanvue', 'manual_stub', 'clickwrap')
  );
