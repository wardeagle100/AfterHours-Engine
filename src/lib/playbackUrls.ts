/**
 * Signed HLS / stem URLs for EpisodePlayer.
 * Falls back to CDN host paths when BUNNY_TOKEN_AUTH_KEY is unset (local scaffold).
 */

import { getBunnyCdnHost, signBunnyUrl } from "./bunnySigner";

export function resolveMediaUrl(
  path: string,
  opts?: { tokenAuth?: boolean; isDirectory?: boolean },
): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const tokenAuth = opts?.tokenAuth !== false;
  const hasKey = Boolean(process.env.BUNNY_TOKEN_AUTH_KEY);

  if (!tokenAuth || !hasKey) {
    const host = getBunnyCdnHost();
    if (opts?.isDirectory === false || normalized.match(/\.(m4a|mp3|mp4)$/i)) {
      return `https://${host}${normalized}`;
    }
    const mediaPath = normalized.endsWith(".m3u8")
      ? normalized
      : normalized.endsWith("/")
        ? `${normalized}playlist.m3u8`
        : `${normalized}/playlist.m3u8`;
    return `https://${host}${mediaPath}`;
  }

  return signBunnyUrl({
    path: normalized,
    tokenAuth: true,
    isDirectory: opts?.isDirectory !== false,
    expiresInSeconds: 3600,
  });
}

export function resolveNameStemUrl(phoneticKey: string): string {
  const key = phoneticKey.trim().toLowerCase() || "baby";
  return resolveMediaUrl(`/stems/names/${key}.m4a`, {
    tokenAuth: false,
    isDirectory: false,
  });
}
