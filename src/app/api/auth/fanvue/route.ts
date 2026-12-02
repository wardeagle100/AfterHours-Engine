import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  buildFanvueAuthorizeUrl,
  FANVUE_PKCE_COOKIE,
  FANVUE_STATE_COOKIE,
  generateCodeChallenge,
  generateCodeVerifier,
  generateOAuthState,
} from "@/lib/fanvueAuth";

const COOKIE_MAX_AGE = 60 * 10; // 10 minutes

/**
 * Start Fanvue OAuth 2.0 authorization-code + PKCE flow.
 * Stores code_verifier + state in HttpOnly cookies, then redirects.
 * Next 15+: await cookies() before mutating the jar.
 */
export async function GET() {
  try {
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = generateCodeChallenge(codeVerifier);
    const state = generateOAuthState();
    const authorizeUrl = buildFanvueAuthorizeUrl({ codeChallenge, state });

    const jar = await cookies();
    const response = NextResponse.redirect(authorizeUrl);
    const secure = process.env.NODE_ENV === "production";

    // Prefer awaited cookies() API (Next 15/16); also mirror onto response.
    jar.set(FANVUE_PKCE_COOKIE, codeVerifier, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: COOKIE_MAX_AGE,
    });
    jar.set(FANVUE_STATE_COOKIE, state, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: COOKIE_MAX_AGE,
    });

    response.cookies.set(FANVUE_PKCE_COOKIE, codeVerifier, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: COOKIE_MAX_AGE,
    });
    response.cookies.set(FANVUE_STATE_COOKIE, state, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: COOKIE_MAX_AGE,
    });

    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "oauth_start_failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
