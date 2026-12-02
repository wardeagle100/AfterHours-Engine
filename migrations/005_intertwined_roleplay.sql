-- Intertwined Roleplay — session persona/memory + message log.
-- Credit meter for turns lives on viewer_sessions.roleplay_turns_remaining
-- (decrement under SELECT … FOR UPDATE in roleplayEngine).

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS active_persona TEXT
  CHECK (
    active_persona IS NULL
    OR active_persona IN ('hotel_stranger', 'executive_suite', 'forbidden_ex')
  );

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS memory_summary TEXT;

ALTER TABLE viewer_sessions
  ADD COLUMN IF NOT EXISTS roleplay_turns_remaining INT NOT NULL DEFAULT 0
  CHECK (roleplay_turns_remaining >= 0);

CREATE TABLE IF NOT EXISTS roleplay_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES viewer_sessions (id) ON DELETE CASCADE,
  persona TEXT NOT NULL CHECK (
    persona IN ('hotel_stranger', 'executive_suite', 'forbidden_ex')
  ),
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  -- Optional RunPod voice-note job (HMAC mode = voice_note)
  voice_note_job_id TEXT,
  voice_note_cdn_path TEXT,
  voice_note_status TEXT CHECK (
    voice_note_status IS NULL
    OR voice_note_status IN ('queued', 'ready', 'failed', 'refunded')
  ),
  credit_reference_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS roleplay_messages_session_created_idx
  ON roleplay_messages (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS roleplay_messages_session_persona_idx
  ON roleplay_messages (session_id, persona, created_at DESC);

-- Extend credit_ledger reason vocabulary is free-form TEXT already (004).
-- Roleplay uses: roleplay_turn_hold | roleplay_voice_hold | roleplay_turn_refund | roleplay_voice_refund
