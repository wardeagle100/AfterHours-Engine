-- Room 412 Episode 1 seed (idempotent).
-- Runs before 004; ADD COLUMN IF NOT EXISTS so re-runs / ordering stay safe.
-- Catalog row: slug room-412-ep-1, published catalog (is_custom=false).

ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS slug TEXT;

ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS episode_number INT;

ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS published BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS is_custom BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS price_cents_card INT;

ALTER TABLE story_episodes
  ADD COLUMN IF NOT EXISTS price_cents_crypto INT;

-- Unique slug for catalog upserts / lookups (not in 001; added here).
CREATE UNIQUE INDEX IF NOT EXISTS story_episodes_slug_uidx
  ON story_episodes (slug)
  WHERE slug IS NOT NULL;

-- node_key + UNIQUE(episode_id, node_key) — 001 only has id PK; seed uses both.
ALTER TABLE scene_nodes
  ADD COLUMN IF NOT EXISTS node_key TEXT;

UPDATE scene_nodes
SET node_key = id
WHERE node_key IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS scene_nodes_episode_node_key_uidx
  ON scene_nodes (episode_id, node_key);

-- Name-audio CDN cache (fantasy pipeline + Episode 1 fallbacks).
-- Not in 001; phonetic_key PRIMARY KEY is the ON CONFLICT target.
CREATE TABLE IF NOT EXISTS name_audio_cache (
  phonetic_key TEXT PRIMARY KEY,
  bunny_object_key TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'qwen3_tts',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Episode upsert — conflict on id (001 PK). Slug also UNIQUE (partial index).
-- ---------------------------------------------------------------------------
INSERT INTO story_episodes (
  id,
  series_id,
  title,
  entry_node_id,
  slug,
  episode_number,
  published,
  is_custom,
  price_cents_card,
  price_cents_crypto,
  updated_at
) VALUES (
  'room-412-ep-1',
  'room-412',
  'Room 412 — Part 1',
  'bar_intro',
  'room-412-ep-1',
  1,
  TRUE,
  FALSE,
  799,
  599,
  NOW()
)
ON CONFLICT (id) DO UPDATE SET
  series_id = EXCLUDED.series_id,
  title = EXCLUDED.title,
  entry_node_id = EXCLUDED.entry_node_id,
  slug = EXCLUDED.slug,
  episode_number = EXCLUDED.episode_number,
  published = EXCLUDED.published,
  is_custom = EXCLUDED.is_custom,
  price_cents_card = EXCLUDED.price_cents_card,
  price_cents_crypto = EXCLUDED.price_cents_crypto,
  updated_at = NOW();

-- ---------------------------------------------------------------------------
-- Scene nodes (paywall via rating_tier: public_r vs explicit)
-- Conflict on id (001 PK); node_key kept in sync for UNIQUE(episode_id, node_key).
-- ---------------------------------------------------------------------------
INSERT INTO scene_nodes (
  id, episode_id, node_key, title, rating_tier, hls_path, ambient_audio_key, script_ref, graph_json
) VALUES (
  'bar_intro',
  'room-412-ep-1',
  'bar_intro',
  'Hotel Bar',
  'public_r',
  '/episodes/ep1/bar_intro/',
  '/stems/ep1/rain_bar_loop.m4a',
  'ep1/bar_intro',
  '{
    "paywall": false,
    "choices": [
      {
        "id": "ordered_drink",
        "label": "Order a drink",
        "next_node_id": "elevator_slow",
        "flag": { "ep1_bar": "ordered_drink" }
      },
      {
        "id": "took_key",
        "label": "Take the key",
        "next_node_id": "elevator_fast",
        "flag": { "ep1_bar": "took_key" }
      }
    ]
  }'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  episode_id = EXCLUDED.episode_id,
  node_key = EXCLUDED.node_key,
  title = EXCLUDED.title,
  rating_tier = EXCLUDED.rating_tier,
  hls_path = EXCLUDED.hls_path,
  ambient_audio_key = EXCLUDED.ambient_audio_key,
  script_ref = EXCLUDED.script_ref,
  graph_json = EXCLUDED.graph_json;

INSERT INTO scene_nodes (
  id, episode_id, node_key, title, rating_tier, hls_path, ambient_audio_key, script_ref, graph_json
) VALUES (
  'elevator_slow',
  'room-412-ep-1',
  'elevator_slow',
  'Elevator — Slow Ride',
  'public_r',
  '/episodes/ep1/elevator_slow/',
  '/stems/ep1/rain_bar_loop.m4a',
  'ep1/elevator_slow',
  '{
    "paywall": false,
    "choices": [
      {
        "id": "to_room",
        "label": "Follow her to the room",
        "next_node_id": "room_explicit_1"
      }
    ]
  }'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  episode_id = EXCLUDED.episode_id,
  node_key = EXCLUDED.node_key,
  title = EXCLUDED.title,
  rating_tier = EXCLUDED.rating_tier,
  hls_path = EXCLUDED.hls_path,
  ambient_audio_key = EXCLUDED.ambient_audio_key,
  script_ref = EXCLUDED.script_ref,
  graph_json = EXCLUDED.graph_json;

INSERT INTO scene_nodes (
  id, episode_id, node_key, title, rating_tier, hls_path, ambient_audio_key, script_ref, graph_json
) VALUES (
  'elevator_fast',
  'room-412-ep-1',
  'elevator_fast',
  'Elevator — Fast Ride',
  'public_r',
  '/episodes/ep1/elevator_fast/',
  '/stems/ep1/rain_bar_loop.m4a',
  'ep1/elevator_fast',
  '{
    "paywall": false,
    "choices": [
      {
        "id": "to_room",
        "label": "Open the door",
        "next_node_id": "room_explicit_1"
      }
    ]
  }'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  episode_id = EXCLUDED.episode_id,
  node_key = EXCLUDED.node_key,
  title = EXCLUDED.title,
  rating_tier = EXCLUDED.rating_tier,
  hls_path = EXCLUDED.hls_path,
  ambient_audio_key = EXCLUDED.ambient_audio_key,
  script_ref = EXCLUDED.script_ref,
  graph_json = EXCLUDED.graph_json;

INSERT INTO scene_nodes (
  id, episode_id, node_key, title, rating_tier, hls_path, ambient_audio_key, script_ref, graph_json
) VALUES (
  'room_explicit_1',
  'room-412-ep-1',
  'room_explicit_1',
  'Room 412',
  'explicit',
  '/episodes/ep1/room_explicit_1/',
  '/stems/ep1/room_tone_loop.m4a',
  'ep1/room_explicit_1',
  '{
    "paywall": true,
    "choices": []
  }'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  episode_id = EXCLUDED.episode_id,
  node_key = EXCLUDED.node_key,
  title = EXCLUDED.title,
  rating_tier = EXCLUDED.rating_tier,
  hls_path = EXCLUDED.hls_path,
  ambient_audio_key = EXCLUDED.ambient_audio_key,
  script_ref = EXCLUDED.script_ref,
  graph_json = EXCLUDED.graph_json;

-- ---------------------------------------------------------------------------
-- Splice cues (spoken-name windows)
-- 001: splice_cues.id TEXT PRIMARY KEY — ON CONFLICT (id) is valid.
-- ---------------------------------------------------------------------------
INSERT INTO splice_cues (
  id, scene_node_id, at_seconds, prefix_stem_key, suffix_stem_key, line_id
) VALUES (
  'ep1_bar_name',
  'bar_intro',
  18.5,
  '/stems/ep1/bar_prefix.m4a',
  '/stems/ep1/bar_suffix.m4a',
  'ep1_bar_name'
)
ON CONFLICT (id) DO UPDATE SET
  scene_node_id = EXCLUDED.scene_node_id,
  at_seconds = EXCLUDED.at_seconds,
  prefix_stem_key = EXCLUDED.prefix_stem_key,
  suffix_stem_key = EXCLUDED.suffix_stem_key,
  line_id = EXCLUDED.line_id;

INSERT INTO splice_cues (
  id, scene_node_id, at_seconds, prefix_stem_key, suffix_stem_key, line_id
) VALUES (
  'ep1_elevator_name',
  'elevator_slow',
  8.0,
  '/stems/ep1/elevator_prefix.m4a',
  '/stems/ep1/elevator_suffix.m4a',
  'ep1_elevator_name'
)
ON CONFLICT (id) DO UPDATE SET
  scene_node_id = EXCLUDED.scene_node_id,
  at_seconds = EXCLUDED.at_seconds,
  prefix_stem_key = EXCLUDED.prefix_stem_key,
  suffix_stem_key = EXCLUDED.suffix_stem_key,
  line_id = EXCLUDED.line_id;

-- Mirror elevator name splice onto the fast branch (same stems, unique cue id).
INSERT INTO splice_cues (
  id, scene_node_id, at_seconds, prefix_stem_key, suffix_stem_key, line_id
) VALUES (
  'ep1_elevator_name_fast',
  'elevator_fast',
  6.0,
  '/stems/ep1/elevator_prefix.m4a',
  '/stems/ep1/elevator_suffix.m4a',
  'ep1_elevator_name'
)
ON CONFLICT (id) DO UPDATE SET
  scene_node_id = EXCLUDED.scene_node_id,
  at_seconds = EXCLUDED.at_seconds,
  prefix_stem_key = EXCLUDED.prefix_stem_key,
  suffix_stem_key = EXCLUDED.suffix_stem_key,
  line_id = EXCLUDED.line_id;

INSERT INTO splice_cues (
  id, scene_node_id, at_seconds, prefix_stem_key, suffix_stem_key, line_id
) VALUES (
  'ep1_paywall_name',
  'room_explicit_1',
  4.0,
  '/stems/ep1/room_prefix.m4a',
  '/stems/ep1/room_suffix.m4a',
  'ep1_paywall_name'
)
ON CONFLICT (id) DO UPDATE SET
  scene_node_id = EXCLUDED.scene_node_id,
  at_seconds = EXCLUDED.at_seconds,
  prefix_stem_key = EXCLUDED.prefix_stem_key,
  suffix_stem_key = EXCLUDED.suffix_stem_key,
  line_id = EXCLUDED.line_id;

-- ---------------------------------------------------------------------------
-- Fallback name-audio cache (baby / bey-bee phonetic variants)
-- ---------------------------------------------------------------------------
INSERT INTO name_audio_cache (phonetic_key, bunny_object_key, source, updated_at)
VALUES
  ('baby', '/stems/names/baby.m4a', 'qwen3_tts', NOW()),
  ('bey-bee', '/stems/names/bey-bee.m4a', 'qwen3_tts', NOW())
ON CONFLICT (phonetic_key) DO UPDATE SET
  bunny_object_key = EXCLUDED.bunny_object_key,
  source = EXCLUDED.source,
  updated_at = NOW();
