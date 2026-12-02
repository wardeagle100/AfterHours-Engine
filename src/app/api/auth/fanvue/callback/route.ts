import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  exchangeFanvueCode,
  FANVUE_PKCE_COOKIE,
  FANVUE_STATE_COOKIE,
  fanvueApiFetch,
} from "@/lib/fanvueAuth";

/**
 * Fanvue OAuth callback: validate state, exchange code + PKCE verifier,
 * fetch /v1/users/me with Bearer JWT + X-Fanvue-API-Version.
 * Persist fanvue_user_uuid on ViewerSession in a later DB wire-up.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return NextResponse.json(
      {
        ok: false,
        error: "oauth_denied",
        detail: error,
        description: url.searchParams.get("error_description"),
      },
      { status: 400 },
    );
  }

  if (!code || !state) {
    return NextResponse.json(
      { ok: false, error: "missing_code_or_state" },
      { status: 400 },
    );
  }

  const jar = await cookies();
  const storedState = jar.get(FANVUE_STATE_COOKIE)?.value;
  const codeVerifier = jar.get(FANVUE_PKCE_COOKIE)?.value;

  if (!storedState || storedState !== state) {
    return NextResponse.json(
      { ok: false, error: "invalid_state" },
      { status: 400 },
    );
  }
  if (!codeVerifier) {
    return NextResponse.json(
      { ok: false, error: "missing_code_verifier" },
      { status: 400 },
    );
  }

  try {
    const tokens = await exchangeFanvueCode({ code, codeVerifier });
    const meRes = await fanvueApiFetch("/v1/users/me", tokens.access_token);
    const me = meRes.ok ? await meRes.json() : null;

    const response = NextResponse.json({
      ok: true,
      connected: true,
      // Zero PII retention beyond uuid for session linkage
      fanvue_user_uuid: me?.uuid ?? me?.id ?? null,
      scopes: tokens.scope ?? null,
    });

    response.cookies.delete(FANVUE_PKCE_COOKIE);
    response.cookies.delete(FANVUE_STATE_COOKIE);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "token_exchange_failed";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
