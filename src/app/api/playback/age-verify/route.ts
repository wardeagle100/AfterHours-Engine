import { NextResponse } from "next/server";
import {
  getRoleplayStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import {
  getViewerSession,
  updateViewerSession,
} from "@/lib/viewerSessionStore";

/**
 * POST /api/playback/age-verify { sessionId }
 * Server-set age_verified after the 18+ clickwrap. The client can no longer
 * write `ageVerified` through PATCH /api/playback/session or session create.
 * Stores only the flag + provider label (no PII). Until a real provider
 * (e.g. Fanvue) calls this path, the provider is `manual_stub`.
 */
export async function POST(request: Request) {
  let body: { sessionId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }
  const sessionId = body.sessionId?.trim();
  if (!sessionId) {
    return NextResponse.json(
      { ok: false, error: "missing_sessionId" },
      { status: 400 },
    );
  }

  const existing = getViewerSession(sessionId);
  if (!existing) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }
  if (!existing.ageClickwrap) {
    return NextResponse.json(
      { ok: false, error: "age_clickwrap_required" },
      { status: 403 },
    );
  }

  const session = updateViewerSession(sessionId, {
    ageVerified: true,
    flags: {
      ...existing.flags,
      age_verification_provider: "manual_stub",
    },
  });
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }

  for (const rp of new Set([getScaffoldRoleplayStore(), getRoleplayStore()])) {
    try {
      const locked = await rp.lockSession(sessionId);
      locked.ageVerified = true;
      locked.ageVerificationProvider = "manual_stub";
      await rp.saveSession(locked);
    } catch (err) {
      console.error("[age-verify] store update failed", err);
    }
  }

  return NextResponse.json({
    ok: true,
    ageVerified: true,
    provider: "manual_stub",
  });
}
