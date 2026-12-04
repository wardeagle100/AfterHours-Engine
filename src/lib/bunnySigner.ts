/**
 * Bunny CDN Advanced Token Authentication — path-based directory tokens for HLS.
 * Algorithm matches BunnyWay/BunnyCDN.TokenAuthentication (nodejs/token.js).
 *
 * Directory form embeds `/bcdn_token=…&expires=…&token_path=…` in the path so
 * playlist + segment requests inherit the token.
 */

import { createHmac } from "crypto";
import { isIP } from "net";
import {
  resolveBunnyCdnHost,
  resolveBunnyTokenAuthDirPath,
  resolveBunnyTokenAuthKey,
} from "@/config/bunny";

export type BunnySignedUrlOptions = {
  /** Absolute or host-relative HLS directory/file path, e.g. /hls/room-412/ep1/lobby/ */
  path: string;
  /** Relative expiry from now (seconds). Ignored when expiresAt is set. */
  expiresInSeconds?: number;
  /** Absolute Unix expiry. */
  expiresAt?: number;
  /** When false, return plain CDN URL (public R-rated intros). */
  tokenAuth?: boolean;
  /** Directory-level path prefix authorized by the token (defaults to path dirname). */
  tokenPath?: string;
  /** Embed token in path (`/bcdn_token=…`) — required for HLS segment inheritance. */
  isDirectory?: boolean;
  /** Optional IP lock. */
  userIp?: string;
};

const SIGNED_TOKEN_PARAMS = new Set([
  "token_path",
  "token_countries",
  "token_countries_blocked",
  "token_referer",
]);

function requireBunnyCdnHost(): string {
  const value = resolveBunnyCdnHost();
  if (!value) {
    throw new Error("Missing env BUNNY_CDN_HOST (or BUNNY_CDN_PULL_HOST)");
  }
  return value;
}

function requireBunnyTokenAuthKey(): string {
  const value = resolveBunnyTokenAuthKey();
  if (!value) {
    throw new Error("Missing env BUNNY_TOKEN_AUTH_KEY (or BUNNY_TOKEN_KEY)");
  }
  return value;
}

export function getBunnyCdnHost(): string {
  return resolveBunnyCdnHost() ?? "cdn.example.b-cdn.net";
}

export function getBunnyTokenAuthKey(): string | undefined {
  return resolveBunnyTokenAuthKey();
}

function normalizePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

function directoryTokenPath(path: string): string {
  if (path.endsWith("/")) {
    return path;
  }
  const idx = path.lastIndexOf("/");
  return idx <= 0 ? "/" : path.slice(0, idx + 1);
}

/**
 * Resolve token_path for Advanced Token Auth.
 * If BUNNY_TOKEN_AUTH_DIR_PATH is set but does not prefix the media path
 * (e.g. /hls/ vs /episodes/…), fall back to the media directory — a mismatched
 * token_path is a common cause of Bunny CDN 403s.
 */
export function resolveTokenPathForMedia(
  mediaPath: string,
  explicitTokenPath?: string,
): string {
  if (explicitTokenPath?.trim()) {
    return explicitTokenPath.trim();
  }
  const normalized = normalizePath(mediaPath);
  const configured = resolveBunnyTokenAuthDirPath();
  if (configured) {
    const dir = configured.endsWith("/") ? configured : `${configured}/`;
    if (dir === "/" || normalized === dir || normalized.startsWith(dir)) {
      return configured.endsWith("/") ? configured.slice(0, -1) || "/" : configured;
    }
    console.warn(
      "[bunnySigner] BUNNY_TOKEN_AUTH_DIR_PATH does not cover media path; using media directory",
      {
        configuredDir: dir,
        mediaPathPrefix: normalized.slice(0, 96),
      },
    );
  }
  return directoryTokenPath(
    normalized.endsWith(".m3u8") ? normalized : normalized,
  );
}

function userIpToBytes(userIp: string): Buffer {
  const family = isIP(userIp);
  if (family === 4) {
    const parts = userIp.split(".");
    const buf = Buffer.alloc(4);
    for (let i = 0; i < 4; i++) {
      const n = Number(parts[i]);
      if (!Number.isInteger(n) || n < 0 || n > 255) {
        throw new Error(`userIp '${userIp}' is not a valid IP address`);
      }
      buf[i] = n;
    }
    return buf;
  }
  if (family === 6) {
    const buf = parseIpv6(userIp);
    buf.fill(0, 8); // mask to /64
    return buf;
  }
  throw new Error(`userIp '${userIp}' is not a valid IP address`);
}

function parseIpv6(str: string): Buffer {
  let working = str;
  let trailingV4: number[] | null = null;
  const lastColon = working.lastIndexOf(":");
  if (lastColon !== -1 && working.indexOf(".") > lastColon) {
    const tail = working.slice(lastColon + 1);
    if (isIP(tail) !== 4) {
      throw new Error(`userIp '${str}' is not a valid IP address`);
    }
    trailingV4 = tail.split(".").map(Number);
    working = `${working.slice(0, lastColon)}:0:0`;
  }

  const halves = working.split("::");
  if (halves.length > 2) {
    throw new Error(`userIp '${str}' is not a valid IP address`);
  }

  const left = halves[0] === "" ? [] : halves[0].split(":");
  const right =
    halves.length === 2 && halves[1] !== "" ? halves[1].split(":") : [];
  const totalGiven = left.length + right.length;

  if (halves.length === 1 && totalGiven !== 8) {
    throw new Error(`userIp '${str}' is not a valid IP address`);
  }
  if (halves.length === 2 && totalGiven > 7) {
    throw new Error(`userIp '${str}' is not a valid IP address`);
  }

  const fillCount = halves.length === 2 ? 8 - totalGiven : 0;
  const hextets = [...left, ...Array(fillCount).fill("0"), ...right];
  if (hextets.length !== 8) {
    throw new Error(`userIp '${str}' is not a valid IP address`);
  }

  const buf = Buffer.alloc(16);
  for (let i = 0; i < 8; i++) {
    const h = hextets[i];
    if (!/^[0-9A-Fa-f]{1,4}$/.test(h)) {
      throw new Error(`userIp '${str}' is not a valid IP address`);
    }
    const n = parseInt(h, 16);
    buf[i * 2] = (n >>> 8) & 0xff;
    buf[i * 2 + 1] = n & 0xff;
  }

  if (trailingV4) {
    for (let i = 0; i < 4; i++) {
      buf[12 + i] = trailingV4[i];
    }
  }
  return buf;
}

export type SignBunnyAdvancedOptions = {
  url: string;
  securityKey: string;
  expirationTime?: number;
  userIp?: string;
  isDirectory?: boolean;
  pathAllowed?: string;
  countriesAllowed?: string;
  countriesBlocked?: string;
  ignoreParams?: boolean;
  expiresAt?: number | null;
  speedLimit?: number;
  tokenReferer?: string;
};

/**
 * Low-level Advanced Token Auth signer (query or path-based directory tokens).
 */
export function signBunnyAdvancedUrl(
  options: SignBunnyAdvancedOptions,
): string {
  const {
    url,
    securityKey,
    expirationTime = 86400,
    userIp = "",
    isDirectory = false,
    pathAllowed = "",
    countriesAllowed = "",
    countriesBlocked = "",
    ignoreParams = false,
    expiresAt = null,
    speedLimit = 0,
    tokenReferer = "",
  } = options;

  if (!securityKey) {
    throw new Error("securityKey must not be empty");
  }
  if (expirationTime < 0) {
    throw new Error("expirationTime must be non-negative");
  }

  const parsed = new URL(url);
  const queryParams: Record<string, string> = {};
  for (const [key, value] of parsed.searchParams) {
    if (Object.prototype.hasOwnProperty.call(queryParams, key)) {
      throw new Error(`Duplicate query parameter "${key}" is not supported`);
    }
    queryParams[key] = value;
  }

  for (const key of [
    "token",
    "expires",
    "token_path",
    "token_countries",
    "token_countries_blocked",
    "token_referer",
    "token_ignore_params",
    "limit",
  ]) {
    delete queryParams[key];
  }

  if (isDirectory && Object.keys(queryParams).length > 0) {
    throw new Error("Directory tokens do not support URL query parameters");
  }

  if (countriesAllowed) {
    queryParams.token_countries = countriesAllowed;
  }
  if (countriesBlocked) {
    queryParams.token_countries_blocked = countriesBlocked;
  }
  if (tokenReferer) {
    queryParams.token_referer = tokenReferer;
  }
  if (speedLimit > 0) {
    queryParams.limit = String(speedLimit);
  }

  const expires =
    expiresAt != null
      ? String(expiresAt)
      : String(Math.floor(Date.now() / 1000) + expirationTime);

  const parameters: Record<string, string> = {};
  for (const [key, value] of Object.entries(queryParams)) {
    if (!ignoreParams || SIGNED_TOKEN_PARAMS.has(key)) {
      parameters[key] = value;
    }
  }
  if (ignoreParams) {
    parameters.token_ignore_params = "true";
  }
  if (pathAllowed) {
    parameters.token_path = pathAllowed;
  }

  const sortedEntries = Object.entries(parameters).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const signaturePath = pathAllowed || parsed.pathname;
  const signingData = sortedEntries.map(([k, v]) => `${k}=${v}`).join("&");
  const urlData = sortedEntries
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");

  const hasIp = Boolean(userIp);
  const ipBytes = hasIp ? userIpToBytes(userIp) : Buffer.alloc(0);
  const flagsPrefix = hasIp ? "1-" : "";

  const hmac = createHmac("sha256", securityKey);
  hmac.update(signaturePath);
  hmac.update(expires);
  hmac.update(ipBytes);
  hmac.update(signingData);
  const digest = hmac.digest();

  const token =
    "HS256-" +
    flagsPrefix +
    digest
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

  const base = `${parsed.protocol}//${parsed.host}`;
  const tail = urlData ? `&${urlData}` : "";

  if (isDirectory) {
    return `${base}/bcdn_token=${token}${tail}&expires=${expires}${parsed.pathname}`;
  }
  return `${base}${parsed.pathname}?token=${token}${tail}&expires=${expires}`;
}

function isDirectMediaFile(path: string): boolean {
  return /\.(m4a|mp3|mp4|m4s)$/i.test(path);
}

/**
 * Build a CDN URL. HLS directories use path-based directory tokens so segments
 * inherit auth. Direct media files (.m4a/.mp4) use query tokens.
 * When tokenAuth is false AND no key is required, returns a plain URL — but
 * zones with Advanced Token Auth must still sign (callers should leave tokenAuth on).
 */
export function signBunnyUrl(options: BunnySignedUrlOptions): string {
  const host = getBunnyCdnHost();
  const path = normalizePath(options.path);
  const directFile = isDirectMediaFile(path);
  const mediaPath = path.endsWith(".m3u8") || directFile
    ? path
    : path.endsWith("/")
      ? `${path}playlist.m3u8`
      : `${path}/playlist.m3u8`;
  const base = `https://${host}${mediaPath}`;

  if (options.tokenAuth === false) {
    return base;
  }

  const tokenKey = resolveBunnyTokenAuthKey();
  if (!tokenKey) {
    throw new Error("Missing env BUNNY_TOKEN_AUTH_KEY (or BUNNY_TOKEN_KEY)");
  }

  const isDirectory = directFile ? false : options.isDirectory !== false;
  const tokenPath = resolveTokenPathForMedia(
    path.endsWith(".m3u8") || directFile ? path : path,
    options.tokenPath,
  );

  // Diagnostics only — never log the security key.
  const quiet =
    process.env.NODE_ENV === "test" ||
    process.env.npm_lifecycle_event === "test";
  if (!quiet) {
    console.info("[bunnySigner] signed CDN URL", {
      host,
      isDirectory,
      tokenPath,
      mediaPathPrefix: mediaPath.slice(0, 96),
      keyConfigured: true,
      keySource: process.env.BUNNY_TOKEN_AUTH_KEY?.trim()
        ? "BUNNY_TOKEN_AUTH_KEY"
        : "BUNNY_TOKEN_KEY",
    });
  }

  return signBunnyAdvancedUrl({
    url: base,
    securityKey: tokenKey,
    expirationTime: options.expiresInSeconds ?? 3600,
    expiresAt: options.expiresAt ?? null,
    isDirectory,
    pathAllowed: tokenPath,
    userIp: options.userIp ?? "",
  });
}

export function assertBunnyConfigured(): void {
  requireBunnyCdnHost();
  requireBunnyTokenAuthKey();
}
