import { createHash, randomBytes } from "crypto";

/** Fanvue OAuth 2.0 auth-code + PKCE (confidential client, client_secret_basic). */
export const FANVUE_AUTH_URL = "https://auth.fanvue.com/oauth2/auth";
export const FANVUE_TOKEN_URL = "https://auth.fanvue.com/oauth2/token";
export const FANVUE_API_BASE = "https://api.fanvue.com";
export const FANVUE_API_VERSION = "2025-06-26";

/** App scopes requested for Experiences + creator payments (no Checkout Links). */
export const FANVUE_OAUTH_SCOPES = [
  "openid",
  "offline_access",
  "offline",
  "read:self",
  "read:creator",
  "read:experience",
] as const;

export const FANVUE_PKCE_COOKIE = "fv_pkce";
export const FANVUE_STATE_COOKIE = "fv_oauth_state";

function base64UrlEncode(buffer: Buffer): string {
  return buffer
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export function generateCodeVerifier(): string {
  return base64UrlEncode(randomBytes(32));
}

export function generateCodeChallenge(verifier: string): string {
  return base64UrlEncode(createHash("sha256").update(verifier).digest());
}

export function generateOAuthState(): string {
  return base64UrlEncode(randomBytes(32));
}

export function getFanvueRedirectUri(): string {
  const site =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:3000";
  return (
    process.env.FANVUE_OAUTH_REDIRECT_URI ??
    `${site.replace(/\/$/, "")}/api/auth/fanvue/callback`
  );
}

export function buildFanvueAuthorizeUrl(params: {
  codeChallenge: string;
  state: string;
}): string {
  const clientId = process.env.FANVUE_CLIENT_ID;
  if (!clientId) {
    throw new Error("Missing env FANVUE_CLIENT_ID");
  }

  const url = new URL(FANVUE_AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", getFanvueRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", FANVUE_OAUTH_SCOPES.join(" "));
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export type FanvueTokenResponse = {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
};

function basicAuthHeader(clientId: string, clientSecret: string): string {
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
}

export async function exchangeFanvueCode(params: {
  code: string;
  codeVerifier: string;
}): Promise<FanvueTokenResponse> {
  const clientId = process.env.FANVUE_CLIENT_ID;
  const clientSecret = process.env.FANVUE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Missing FANVUE_CLIENT_ID or FANVUE_CLIENT_SECRET");
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: getFanvueRedirectUri(),
    code_verifier: params.codeVerifier,
  });

  const res = await fetch(FANVUE_TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(clientId, clientSecret),
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Fanvue token exchange failed (${res.status}): ${text}`);
  }

  return (await res.json()) as FanvueTokenResponse;
}

/** Authenticated Fanvue API call: Bearer JWT + X-Fanvue-API-Version. */
export async function fanvueApiFetch(
  path: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<Response> {
  const url = path.startsWith("http")
    ? path
    : `${FANVUE_API_BASE}${path.startsWith("/") ? path : `/${path}`}`;

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  headers.set("X-Fanvue-API-Version", FANVUE_API_VERSION);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  return fetch(url, { ...init, headers });
}
