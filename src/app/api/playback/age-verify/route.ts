import { NextResponse } from "next/server";
import {
  getRoleplayStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import {
  AGE_PROVIDER_CLICKWRAP,
  requireThirdPartyIdv,
} from "@/lib/ageVerification";
import { trustedGeoFromHeaders } from "@/lib/requestGeo";
import { resolveViewerSession } from "@/lib/viewerSessionResolve";
import { updateViewerSession } from "@/lib/viewerSessionStore";

/**
 * POST /api/playback/age-verify { sessionId, attested: true }
 * The 18+ self-attestation clickwrap, recorded server-side. The call itself is
 * the attestation (explicit `attested: true`), so it works for every visitor
 * regardless of geo or which serverless instance holds the session. Stores only
 * age_verified + age_verification_provider='clickwrap' (no PII), on the viewer
 * session and the roleplay/Neon store. With REQUIRE_THIRD_PARTY_IDV=true the
 * clickwrap does not satisfy regulated sessions (they stay unverified).
 */
export async function POST(request: Request) {
  let body: { sessionId?: string; attested?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const sessionId = body.sessionId?.trim();
  if (!sessionId) {
    return NextResponse.json({ ok: false, error: "missing_sessionId" }, { status: 400 });
  }
  if (body.attested !== true) {
    return NextResponse.json(
      { ok: false, error: "age_clickwrap_required" },
      { status: 403 },
    );
  }

  const existing = await resolveViewerSession(sessionId, request.headers);
  if (!existing) {
    return NextResponse.json({ ok: false, error: "session_not_found" }, { status: 404 });
  }

  const geo = trustedGeoFromHeaders(request.headers);
  const regulated = Boolean(existing.regulated || geo.regulated);
  const thirdPartyOnly = regulated && requireThirdPartyIdv();
  const verified = !thirdPartyOnly;

  // Durable write first: never report success if Neon did not take it.
  const stores = new Set([getScaffoldRoleplayStore(), getRoleplayStore()]);
  try {
    for (const rp of stores) {
      const locked = await rp.lockSession(sessionId);
      if (regulated) {
        locked.regulated = true;
        if (geo.regulated) locked.geo = { country: geo.country, region: geo.region };
      }
      if (verified) {
        locked.ageVerified = true;
        locked.ageVerificationProvider = AGE_PROVIDER_CLICKWRAP;
      }
      await rp.saveSession(locked);
    }
  } catch (err) {
    console.error("[age-verify] persist failed", err);
    return NextResponse.json({ ok: false, error: "persist_failed" }, { status: 503 });
  }

  const session = updateViewerSession(sessionId, {
    ageClickwrap: true,
    regulated,
    ...(verified
      ? {
          ageVerified: true,
          flags: {
            ...existing.flags,
            age_verification_provider: AGE_PROVIDER_CLICKWRAP,
          },
        }
      : {}),
  });
  if (!session) {
    return NextResponse.json({ ok: false, error: "session_not_found" }, { status: 404 });
  }

  if (thirdPartyOnly) {
    return NextResponse.json({
      ok: true,
      ageClickwrap: true,
      ageVerified: false,
      requiresThirdParty: true,
      message:
        "Your jurisdiction requires third-party age verification. Self-confirmation is not enough here.",
    });
  }

  return NextResponse.json({
    ok: true,
    ageClickwrap: true,
    ageVerified: true,
    provider: AGE_PROVIDER_CLICKWRAP,
  });
}
