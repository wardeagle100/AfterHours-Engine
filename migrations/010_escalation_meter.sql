-- AC-30 Escalation meter — Tension/Trust score on the Phone session.
-- Stages derived in app code: Stranger (0) → Intimate (3) → Room 412 Key (6).

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS escalation_score INT NOT NULL DEFAULT 0
  CHECK (escalation_score >= 0);
