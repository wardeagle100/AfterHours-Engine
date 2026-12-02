/**
 * Bunny CDN / token-auth env resolution.
 * Accepts Cursor secret names as aliases of the app's canonical vars.
 */

export function resolveBunnyCdnHost(): string | undefined {
  const host =
    process.env.BUNNY_CDN_HOST?.trim() ||
    process.env.BUNNY_CDN_PULL_HOST?.trim() ||
    "";
  return host || undefined;
}

export function resolveBunnyTokenAuthKey(): string | undefined {
  const key =
    process.env.BUNNY_TOKEN_AUTH_KEY?.trim() ||
    process.env.BUNNY_TOKEN_KEY?.trim() ||
    "";
  return key || undefined;
}

export function resolveBunnyTokenAuthDirPath(): string | undefined {
  const path = process.env.BUNNY_TOKEN_AUTH_DIR_PATH?.trim();
  return path || undefined;
}
