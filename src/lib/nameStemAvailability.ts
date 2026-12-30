/**
 * Live index of baked `/stems/names/*.{m4a,mp3}` files in Bunny Storage (cached
 * per isolate for 5 minutes). Keeps `/api/names/preview` from emitting dead 404
 * pills, tracks `.m4a` vs ElevenLabs `.mp3` extensions, and lets Episode 1 fall
 * back to `baby.m4a` when a visitor's name isn't baked yet.
 */

import type { NamePreviewVariant } from "./namePreview";
import { resolveNameStemUrl } from "./playbackUrls";

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 2500;

export type NameStemExt = ".m4a" | ".mp3";

type BunnyStorageObject = {
  ObjectName?: string;
  IsDirectory?: boolean;
};

type CacheEntry = {
  cacheKey: string;
  stems: Set<string>;
  exts: Map<string, NameStemExt>;
  fetchedAt: number;
};

let cache: CacheEntry | null = null;

export function clearAvailableNameStemsCache(): void {
  cache = null;
}

/** Register a freshly uploaded stem in the isolate cache immediately. */
export function registerBakedNameStem(
  phoneticKey: string,
  ext: NameStemExt = ".mp3",
): void {
  const clean = phoneticKey.trim().toLowerCase();
  if (!clean || !cache) return;
  cache.stems.add(clean);
  if (!cache.exts.has(clean)) {
    cache.exts.set(clean, ext);
  }
}

export function getNameStemExtension(phoneticKey: string): NameStemExt {
  const clean = phoneticKey.trim().toLowerCase();
  return cache?.exts.get(clean) ?? ".m4a";
}

function resolveBunnyStorageConfig(
  env: Record<string, string | undefined>,
): { host: string; zone: string; accessKey: string } | null {
  const host = env.BUNNY_STORAGE_HOST?.trim();
  const zone = env.BUNNY_STORAGE_ZONE?.trim();
  const accessKey =
    env.BUNNY_STORAGE_PASSWORD?.trim() || env.BUNNY_STORAGE_API_KEY?.trim();
  if (!host || !zone || !accessKey) return null;
  return { host, zone, accessKey };
}

/**
 * Returns the lowercase phonetic keys of `.m4a` / `.mp3` files present under
 * `/stems/names/` in Bunny Storage, or `null` when Bunny Storage credentials
 * are not configured (local dev/unit scaffold).
 */
export async function getAvailableNameStems(opts?: {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: number;
  ttlMs?: number;
  timeoutMs?: number;
}): Promise<Set<string> | null> {
  const cfg = resolveBunnyStorageConfig(opts?.env ?? process.env);
  if (!cfg) return null;

  const now = opts?.now ?? Date.now();
  const ttlMs = opts?.ttlMs ?? DEFAULT_TTL_MS;
  const cacheKey = `${cfg.host}/${cfg.zone}`;

  if (cache && cache.cacheKey === cacheKey && now - cache.fetchedAt < ttlMs) {
    return cache.stems;
  }

  const doFetch = opts?.fetchImpl ?? fetch;
  const url = `https://${cfg.host}/${encodeURIComponent(cfg.zone)}/stems/names/`;

  try {
    const res = await doFetch(url, {
      method: "GET",
      headers: {
        AccessKey: cfg.accessKey,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    if (!res.ok) {
      return cache?.cacheKey === cacheKey ? cache.stems : new Set<string>();
    }
    const items = (await res.json()) as unknown;
    if (!Array.isArray(items)) {
      return cache?.cacheKey === cacheKey ? cache.stems : new Set<string>();
    }

    const stems = new Set<string>();
    const exts = new Map<string, NameStemExt>();
    for (const raw of items as BunnyStorageObject[]) {
      if (raw?.IsDirectory || typeof raw?.ObjectName !== "string") continue;
      const lower = raw.ObjectName.trim().toLowerCase();
      if (lower.endsWith(".m4a") && lower.length > 4) {
        const k = lower.slice(0, -4);
        stems.add(k);
        exts.set(k, ".m4a");
      } else if (lower.endsWith(".mp3") && lower.length > 4) {
        const k = lower.slice(0, -4);
        stems.add(k);
        if (!exts.has(k)) exts.set(k, ".mp3");
      }
    }

    cache = { cacheKey, stems, exts, fetchedAt: now };
    return stems;
  } catch {
    return cache?.cacheKey === cacheKey ? cache.stems : new Set<string>();
  }
}

/** Keep only preview variants backed by an actual `.m4a` / `.mp3` stem when known. */
export function filterAvailableVariants(
  variants: NamePreviewVariant[],
  available: Set<string> | null,
): NamePreviewVariant[] {
  if (available === null) return variants;
  return variants
    .filter((v) => available.has(v.phoneticKey.toLowerCase()))
    .map((v) => {
      const ext = getNameStemExtension(v.phoneticKey);
      return ext === ".m4a"
        ? v
        : { ...v, previewUrl: resolveNameStemUrl(v.phoneticKey, ext) };
    });
}

/**
 * Resolve the phonetic stem key for playback: use the visitor's key when baked,
 * otherwise fall back to `"baby"` so Episode 1's splice cue never hits a 404.
 */
export function resolveAvailablePhoneticKey(
  requestedKey: string | null | undefined,
  available: Set<string> | null,
  fallback = "baby",
): string {
  const clean = requestedKey?.trim().toLowerCase() || fallback;
  if (available === null || available.has(clean)) return clean;
  return available.has(fallback) ? fallback : clean;
}
