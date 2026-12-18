/**
 * Live index of baked `/stems/names/*.m4a` files in Bunny Storage (cached per
 * isolate for 5 minutes). Keeps `/api/names/preview` from emitting dead 404
 * pills and lets Episode 1 fall back to `baby.m4a` when a visitor's name isn't
 * baked yet — while automatically picking up newly uploaded stems without a
 * redeploy.
 */

import type { NamePreviewVariant } from "./namePreview";

const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 2500;

type BunnyStorageObject = {
  ObjectName?: string;
  IsDirectory?: boolean;
};

type CacheEntry = {
  cacheKey: string;
  stems: Set<string>;
  fetchedAt: number;
};

let cache: CacheEntry | null = null;

export function clearAvailableNameStemsCache(): void {
  cache = null;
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
 * Returns the lowercase phonetic keys of `.m4a` files present under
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
    for (const raw of items as BunnyStorageObject[]) {
      if (raw?.IsDirectory || typeof raw?.ObjectName !== "string") continue;
      const lower = raw.ObjectName.trim().toLowerCase();
      if (lower.endsWith(".m4a") && lower.length > 4) {
        stems.add(lower.slice(0, -4));
      }
    }

    cache = { cacheKey, stems, fetchedAt: now };
    return stems;
  } catch {
    return cache?.cacheKey === cacheKey ? cache.stems : new Set<string>();
  }
}

/** Keep only preview variants backed by an actual `.m4a` stem when known. */
export function filterAvailableVariants(
  variants: NamePreviewVariant[],
  available: Set<string> | null,
): NamePreviewVariant[] {
  if (available === null) return variants;
  return variants.filter((v) => available.has(v.phoneticKey.toLowerCase()));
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
