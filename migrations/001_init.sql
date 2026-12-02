-- afterhours-engine initial schema (Postgres).
-- Neutral engineering terms only. No gifting / multi-user linking tables.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ViewerSession
CREATE TABLE IF NOT EXISTS viewer_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  anonymous_key TEXT NOT NULL UNIQUE,
  display_name TEXT,
  phonetic_variant_id TEXT,
  geo_country TEXT,
  geo_region TEXT,
  regulated BOOLEAN NOT NULL DEFAULT FALSE,
  age_clickwrap BOOLEAN NOT NULL DEFAULT FALSE,
  age_clickwrap_at TIMESTAMPTZ,
  age_verified BOOLEAN NOT NULL DEFAULT FALSE,
  age_verified_at TIMESTAMPTZ,
  age_verified_via TEXT CHECK (
    age_verified_via IS NULL
    OR age_verified_via IN ('fanvue', 'manual_stub')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- StoryEpisode
CREATE TABLE IF NOT EXISTS story_episodes (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL,
  title TEXT NOT NULL,
  entry_node_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- SceneNode
CREATE TABLE IF NOT EXISTS scene_nodes (
  id TEXT PRIMARY KEY,
  episode_id TEXT NOT NULL REFERENCES story_episodes (id),
  title TEXT NOT NULL,
  rating_tier TEXT NOT NULL CHECK (rating_tier IN ('public_r', 'explicit')),
  hls_path TEXT NOT NULL,
  ambient_audio_key TEXT NOT NULL,
  script_ref TEXT,
  graph_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- SpliceCue
CREATE TABLE IF NOT EXISTS splice_cues (
  id TEXT PRIMARY KEY,
  scene_node_id TEXT NOT NULL REFERENCES scene_nodes (id) ON DELETE CASCADE,
  at_seconds DOUBLE PRECISION NOT NULL,
  prefix_stem_key TEXT NOT NULL,
  suffix_stem_key TEXT NOT NULL,
  line_id TEXT
);

-- Entitlement (no gifting)
CREATE TABLE IF NOT EXISTS entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES viewer_sessions (id),
  product_sku TEXT NOT NULL,
  episode_id TEXT REFERENCES story_episodes (id),
  source TEXT NOT NULL CHECK (source IN ('fanvue', 'nowpayments')),
  external_ref TEXT NOT NULL,
  requires_age_verified BOOLEAN NOT NULL DEFAULT FALSE,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  UNIQUE (source, external_ref)
);

CREATE TABLE IF NOT EXISTS name_stems (
  phonetic_key TEXT PRIMARY KEY,
  bunny_object_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS post_unlock_opt_ins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES viewer_sessions (id),
  channel TEXT NOT NULL CHECK (channel IN ('email', 'telegram')),
  handle TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'episode-2-tuesday-drop',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, channel)
);

CREATE INDEX IF NOT EXISTS entitlements_session_idx ON entitlements (session_id);
CREATE INDEX IF NOT EXISTS scene_nodes_episode_idx ON scene_nodes (episode_id);
CREATE INDEX IF NOT EXISTS viewer_sessions_geo_idx ON viewer_sessions (geo_country, geo_region);
