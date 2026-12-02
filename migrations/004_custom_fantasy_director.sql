-- Custom Fantasy Director — aligned to scaffold table names from 001_init.sql.
-- story_episodes.id is TEXT (not UUID). Catalog: is_custom = FALSE AND published = TRUE.

-- 1. Scope custom episodes privately so they never appear in public listings
ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS owner_session_id UUID REFERENCES viewer_sessions (id) ON DELETE CASCADE;

ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS is_custom BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS published BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_public_story_episodes
  ON story_episodes (published, series_id)
  WHERE is_custom = FALSE;

CREATE INDEX IF NOT EXISTS idx_owner_custom_story_episodes
  ON story_episodes (owner_session_id, id)
  WHERE is_custom = TRUE;

-- 2. Credit wallets + immutable ledger (prevents double-spend and enables auto-refunds)
CREATE TABLE IF NOT EXISTS credit_wallets (
    session_id UUID PRIMARY KEY REFERENCES viewer_sessions (id) ON DELETE CASCADE,
    balance_credits INT NOT NULL DEFAULT 0 CHECK (balance_credits >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS credit_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES viewer_sessions (id) ON DELETE CASCADE,
    delta_credits INT NOT NULL,          -- +10 purchase, -2 storyboard, -8 animate, +8 refund
    reason TEXT NOT NULL,                -- 'pack_purchase' | 'storyboard_hold' | 'animate_hold' | 'job_refund'
    reference_key TEXT UNIQUE NOT NULL,  -- idempotency key (e.g. 'job_animate:<job_id>')
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Two-stage Custom Fantasy jobs
-- episode_id is TEXT to match story_episodes.id
CREATE TABLE IF NOT EXISTS fantasy_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES viewer_sessions (id) ON DELETE CASCADE,
    episode_id TEXT REFERENCES story_episodes (id) ON DELETE SET NULL,
    user_prompt TEXT NOT NULL,
    chosen_name_snapshot TEXT NOT NULL,
    phonetic_key_snapshot TEXT NOT NULL,
    tts_spelling_snapshot TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'screening',
    -- 'screening' | 'rejected' | 'rendering_storyboard' | 'awaiting_approval'
    -- | 'rendering_video' | 'completed' | 'failed'
    rejection_reason TEXT,
    runpod_storyboard_job_id TEXT,
    runpod_video_job_id TEXT,
    credits_reserved INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fantasy_scenes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fantasy_job_id UUID NOT NULL REFERENCES fantasy_jobs (id) ON DELETE CASCADE,
    scene_index SMALLINT NOT NULL CHECK (scene_index BETWEEN 1 AND 3),
    node_key TEXT NOT NULL,              -- 'custom_s1' | 'custom_s2' | 'custom_s3'
    flux_image_prompt TEXT NOT NULL,
    wan_motion_prompt TEXT NOT NULL,
    dialogue_prefix TEXT NOT NULL,
    dialogue_suffix TEXT NOT NULL,
    keyframe_cdn_path TEXT,              -- '/private/<session>/<job>/s1_keyframe.jpg'
    preview_voice_cdn_path TEXT,         -- opening spoken-name tease on Scene 1
    hls_directory_path TEXT,             -- '/private/<session>/<job>/hls_s1/'
    reroll_count SMALLINT NOT NULL DEFAULT 0,
    UNIQUE (fantasy_job_id, scene_index)
);
