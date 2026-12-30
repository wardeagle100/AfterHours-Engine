/**
 * Live ElevenLabs TTS helper + Bunny Storage write-through caching.
 *
 * - Entrance name stems: synthesized once on cache miss with ElevenLabs Flash
 *   v2.5 (`mp3_44100_128`), uploaded permanently to Bunny Storage
 *   `/stems/names/<phoneticKey>.mp3`, and registered in the isolate stem index
 *   so every subsequent visitor with that name hits Bunny CDN at $0 TTS cost.
 * - Room 412 Phone voice notes: synthesized immediately for Elena's reply and
 *   uploaded to `/private/<sessionId>/voice/<messageId>.mp3` (signed CDN URL).
 */

import { createHash } from "node:crypto";
import { registerBakedNameStem } from "./nameStemAvailability";
import { resolveMediaUrl, resolveNameStemUrl } from "./playbackUrls";

export const ELEVENLABS_API_BASE = "https://api.elevenlabs.io/v1";
export const DEFAULT_ELEVENLABS_MODEL = "eleven_flash_v2_5";

const SAFE_STEM_KEY_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

export type ElevenLabsConfig = {
  apiKey: string | null;
  voiceId: string | null;
  modelId: string;
};

export function getElevenLabsConfig(
  env: Record<string, string | undefined> = process.env,
): ElevenLabsConfig {
  const clean = (v: string | undefined) => {
    const t = v?.trim();
    return t ? t : null;
  };
  return {
    apiKey: clean(env.ELEVENLABS_API_KEY),
    voiceId: clean(env.ELEVENLABS_VOICE_ID),
    modelId: clean(env.ELEVENLABS_MODEL_ID) ?? DEFAULT_ELEVENLABS_MODEL,
  };
}

export function isElevenLabsConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const cfg = getElevenLabsConfig(env);
  return Boolean(cfg.apiKey && cfg.voiceId);
}

function getBunnyStorageWriteConfig(
  env: Record<string, string | undefined> = process.env,
): { host: string; zone: string; accessKey: string } | null {
  const host = env.BUNNY_STORAGE_HOST?.trim();
  const zone = env.BUNNY_STORAGE_ZONE?.trim();
  const accessKey =
    env.BUNNY_STORAGE_PASSWORD?.trim() || env.BUNNY_STORAGE_API_KEY?.trim();
  if (!host || !zone || !accessKey) return null;
  return { host, zone, accessKey };
}

export async function synthesizeElevenLabsMp3(
  text: string,
  opts?: {
    config?: ElevenLabsConfig;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<Buffer | null> {
  const cfg = opts?.config ?? getElevenLabsConfig();
  if (!cfg.apiKey || !cfg.voiceId) return null;
  const cleanText = text.trim();
  if (!cleanText) return null;

  const doFetch = opts?.fetchImpl ?? fetch;
  const url = `${ELEVENLABS_API_BASE}/text-to-speech/${encodeURIComponent(cfg.voiceId)}?output_format=mp3_44100_128`;

  try {
    const res = await doFetch(url, {
      method: "POST",
      headers: {
        "xi-api-key": cfg.apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: cleanText,
        model_id: cfg.modelId,
        voice_settings: {
          stability: 0.42,
          similarity_boost: 0.82,
          style: 0.3,
          use_speaker_boost: true,
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(opts?.timeoutMs ?? 8000),
    });
    if (!res.ok) return null;
    const ab = await res.arrayBuffer();
    if (ab.byteLength < 128) return null;
    return Buffer.from(ab);
  } catch {
    return null;
  }
}

export async function uploadToBunnyStorage(
  remotePath: string,
  bytes: Buffer,
  contentType: string,
  opts?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<string | null> {
  const storage = getBunnyStorageWriteConfig(opts?.env ?? process.env);
  if (!storage) return null;

  const clean = remotePath.replace(/^\/+/, "");
  const checksum = createHash("sha256").update(bytes).digest("hex").toUpperCase();
  const doFetch = opts?.fetchImpl ?? fetch;

  try {
    const res = await doFetch(
      `https://${storage.host}/${encodeURIComponent(storage.zone)}/${clean}`,
      {
        method: "PUT",
        headers: {
          AccessKey: storage.accessKey,
          "Content-Type": contentType,
          Checksum: checksum,
        },
        body: new Uint8Array(bytes),
        cache: "no-store",
        signal: AbortSignal.timeout(opts?.timeoutMs ?? 8000),
      },
    );
    if (!res.ok) return null;
    return `/${clean}`;
  } catch {
    return null;
  }
}

/**
 * Synthesize a missing spoken-name stem once via ElevenLabs and cache it to
 * Bunny Storage `/stems/names/<phoneticKey>.mp3`.
 */
export async function ensureNameStemBaked(
  phoneticKey: string,
  ttsSpelling: string,
  opts?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  },
): Promise<{ ok: true; previewUrl: string } | { ok: false }> {
  const cleanKey = phoneticKey.trim().toLowerCase();
  if (!SAFE_STEM_KEY_RE.test(cleanKey)) return { ok: false };

  const env = opts?.env ?? process.env;
  const config = getElevenLabsConfig(env);
  if (!config.apiKey || !config.voiceId) return { ok: false };

  const mp3 = await synthesizeElevenLabsMp3(ttsSpelling, {
    config,
    fetchImpl: opts?.fetchImpl,
  });
  if (!mp3) return { ok: false };

  const uploaded = await uploadToBunnyStorage(
    `/stems/names/${cleanKey}.mp3`,
    mp3,
    "audio/mpeg",
    { env, fetchImpl: opts?.fetchImpl },
  );

  if (uploaded) {
    registerBakedNameStem(cleanKey, ".mp3");
    return { ok: true, previewUrl: resolveNameStemUrl(cleanKey, ".mp3") };
  }

  // Local dev fallback when Bunny Storage isn't configured.
  return {
    ok: true,
    previewUrl: `data:audio/mpeg;base64,${mp3.toString("base64")}`,
  };
}

/** Strip cliffhanger separator lines before speaking Elena's text out loud. */
export function cleanTextForVoiceNote(raw: string): string {
  const main = raw.split(/\n\n—\n/)[0] ?? raw;
  return main.trim().slice(0, 900);
}

/**
 * Synthesize a Room 412 Phone voice note via ElevenLabs and return a signed
 * Bunny CDN URL (or inline data URI in local dev without Bunny Storage).
 */
export async function synthesizeRoleplayVoiceNote(
  input: {
    sessionId: string;
    messageId: string;
    text: string;
  },
  opts?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  },
): Promise<
  | { ok: true; cdnPath: string | null; voiceNoteUrl: string }
  | { ok: false }
> {
  const env = opts?.env ?? process.env;
  const config = getElevenLabsConfig(env);
  if (!config.apiKey || !config.voiceId) return { ok: false };

  const spoken = cleanTextForVoiceNote(input.text);
  if (!spoken) return { ok: false };

  const mp3 = await synthesizeElevenLabsMp3(spoken, {
    config,
    fetchImpl: opts?.fetchImpl,
  });
  if (!mp3) return { ok: false };

  const safeSession = input.sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeMsg = input.messageId.replace(/[^a-zA-Z0-9_-]/g, "");
  const remotePath = `/private/${safeSession}/voice/${safeMsg}.mp3`;

  const uploaded = await uploadToBunnyStorage(remotePath, mp3, "audio/mpeg", {
    env,
    fetchImpl: opts?.fetchImpl,
  });

  if (uploaded) {
    return {
      ok: true,
      cdnPath: uploaded,
      voiceNoteUrl: resolveMediaUrl(uploaded, { isDirectory: false }),
    };
  }

  return {
    ok: true,
    cdnPath: null,
    voiceNoteUrl: `data:audio/mpeg;base64,${mp3.toString("base64")}`,
  };
}
