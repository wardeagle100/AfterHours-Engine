/**
 * Bunny CDN Advanced Token Authentication (directory-level HMAC) helpers.
 * Public R-rated paths may be unsigned; explicit paths require token auth
 * after entitlement + age_verified + clickwrap.
 */

export type BunnySignedUrlOptions = {
  /** Absolute or host-relative HLS directory path, e.g. /hls/room-412/ep1/lobby/ */
  path: string;
  /** Unix expiry seconds; default 1 hour. */
  expiresInSeconds?: number;
  /** When false, return plain CDN URL (public R-rated intros). */
  tokenAuth?: boolean;
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing env ${name}`);
  }
  return value;
}

export function getBunnyCdnHost(): string {
  return process.env.BUNNY_CDN_HOST ?? "cdn.example.b-cdn.net";
}

/**
 * Build a CDN URL. When tokenAuth is true, attach Advanced Token Auth query
 * params (stub HMAC — wire real Bunny token algorithm before production).
 */
export async function signBunnyUrl(
  options: BunnySignedUrlOptions,
): Promise<string> {
  const host = getBunnyCdnHost();
  const path = options.path.startsWith("/") ? options.path : `/${options.path}`;
  const base = `https://${host}${path}`;

  if (options.tokenAuth === false) {
    return base.endsWith(".m3u8") ? base : `${base}playlist.m3u8`;
  }

  const expiresIn = options.expiresInSeconds ?? 3600;
  const expires = Math.floor(Date.now() / 1000) + expiresIn;
  const tokenKey = process.env.BUNNY_TOKEN_AUTH_KEY;

  const token = tokenKey
    ? await stubDirectoryToken(tokenKey, path, expires)
    : `stub-token-${expires}`;

  const url = new URL(base.endsWith(".m3u8") ? base : `${base}playlist.m3u8`);
  url.searchParams.set("token", token);
  url.searchParams.set("expires", String(expires));
  return url.toString();
}

/** Placeholder digest — replace with Bunny's documented HMAC scheme. */
async function stubDirectoryToken(
  key: string,
  path: string,
  expires: number,
): Promise<string> {
  const payload = `${path}${expires}${key}`;
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const enc = new TextEncoder();
    const digest = await crypto.subtle.digest("SHA-256", enc.encode(payload));
    return Buffer.from(digest).toString("base64url");
  }
  return Buffer.from(payload).toString("base64url");
}

export function assertBunnyConfigured(): void {
  requireEnv("BUNNY_CDN_HOST");
  requireEnv("BUNNY_TOKEN_AUTH_KEY");
}
