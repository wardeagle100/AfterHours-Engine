/**
 * Signed HLS / stem URLs for EpisodePlayer.
 * Falls back to CDN host paths when token auth key is unset (local scaffold).
 * When a token key is present, always sign — Bunny pull zones with Advanced
 * Token Auth reject unsigned URLs even for public R-rated intros.
 */

import {
  getBunnyCdnHost,
  getBunnyTokenAuthKey,
  signBunnyUrl,
} from "./bunnySigner";

function isDirectMediaFile(path: string): boolean {
  return /\.(m4a|mp3|mp4|m4s)$/i.test(path);
}

export function resolveMediaUrl(
  path: string,
  opts?: { tokenAuth?: boolean; isDirectory?: boolean },
): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const directFile = isDirectMediaFile(normalized);
  const isDirectory =
    opts?.isDirectory !== undefined ? opts.isDirectory : !directFile;
  const hasKey = Boolean(getBunnyTokenAuthKey());

  // Unsigned only when no token key is configured (local scaffold).
  if (!hasKey) {
    const host = getBunnyCdnHost();
    if (directFile || opts?.isDirectory === false) {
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
    isDirectory,
    expiresInSeconds: 3600,
  });
}

export function resolveNameStemUrl(
  phoneticKey: string,
  ext: ".m4a" | ".mp3" = ".m4a",
): string {
  const key = phoneticKey.trim().toLowerCase() || "baby";
  return resolveMediaUrl(`/stems/names/${key}${ext}`, {
    isDirectory: false,
  });
}
