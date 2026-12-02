import { NextResponse } from "next/server";
import { ROOM_412_EP1 } from "@/lib/episodeGraph";
import {
  createViewerSession,
  getViewerSession,
  updateViewerSession,
} from "@/lib/viewerSessionStore";
import {
  getScaffoldCreditStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import { grantCredits } from "@/lib/credits";

/**
 * POST /api/playback/session — create anonymous viewer session.
 * GET  /api/playback/session?sessionId= — fetch session snapshot.
 * PATCH /api/playback/session — age clickwrap / entitlement stubs.
 */
export async function POST(request: Request) {
  let body: {
    displayName?: string;
    phoneticKey?: string;
    ttsSpelling?: string;
    regulated?: boolean;
    ageVerified?: boolean;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    /* empty body ok */
  }

  const session = createViewerSession({
    displayName: body.displayName,
    phoneticKey: body.phoneticKey,
    ttsSpelling: body.ttsSpelling,
    regulated: body.regulated,
    ageVerified: body.ageVerified,
    entryNodeId: ROOM_412_EP1.entryNodeId,
  });

  // Seed scaffold credits + roleplay turns for local UX.
  const credits = getScaffoldCreditStore();
  await grantCredits(
    credits,
    session.sessionId,
    session.creditBalance,
    "pack_purchase",
    `scaffold_pack:${session.sessionId}`,
  ).catch(() => undefined);

  const rp = getScaffoldRoleplayStore();
  const locked = await rp.lockSession(session.sessionId);
  locked.roleplayTurnsRemaining = session.roleplayTurnsRemaining;
  locked.regulated = session.regulated;
  locked.ageVerified = session.ageVerified;
  locked.geo = {
    country: session.regulated ? "US" : "US",
    region: session.regulated ? "TX" : "CA",
  };
  await rp.saveSession(locked);

  return NextResponse.json({
    ok: true,
    session: publicSession(session),
    episodeSlug: ROOM_412_EP1.slug,
  });
}

export async function GET(request: Request) {
  const sessionId = new URL(request.url).searchParams.get("sessionId")?.trim();
  if (!sessionId) {
    return NextResponse.json(
      { ok: false, error: "missing_sessionId" },
      { status: 400 },
    );
  }
  const session = getViewerSession(sessionId);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true, session: publicSession(session) });
}

export async function PATCH(request: Request) {
  let body: {
    sessionId?: string;
    ageClickwrap?: boolean;
    ageVerified?: boolean;
    hasEntitlement?: boolean;
    displayName?: string;
    phoneticKey?: string;
  };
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

  const patch: Parameters<typeof updateViewerSession>[1] = {};
  if (typeof body.ageClickwrap === "boolean") {
    patch.ageClickwrap = body.ageClickwrap;
  }
  if (typeof body.ageVerified === "boolean") {
    patch.ageVerified = body.ageVerified;
  }
  if (typeof body.hasEntitlement === "boolean") {
    patch.hasEntitlement = body.hasEntitlement;
  }
  if (body.displayName?.trim()) {
    patch.displayName = body.displayName.trim();
  }
  if (body.phoneticKey?.trim()) {
    patch.phoneticKey = body.phoneticKey.trim().toLowerCase();
  }

  const session = updateViewerSession(sessionId, patch);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }

  if (typeof body.ageVerified === "boolean") {
    const rp = getScaffoldRoleplayStore();
    const locked = await rp.lockSession(sessionId);
    locked.ageVerified = body.ageVerified;
    await rp.saveSession(locked);
  }

  return NextResponse.json({ ok: true, session: publicSession(session) });
}

function publicSession(session: ReturnType<typeof createViewerSession>) {
  return {
    sessionId: session.sessionId,
    displayName: session.displayName,
    phoneticKey: session.phoneticKey,
    ttsSpelling: session.ttsSpelling,
    regulated: session.regulated,
    ageClickwrap: session.ageClickwrap,
    ageVerified: session.ageVerified,
    hasEntitlement: session.hasEntitlement,
    currentNodeId: session.currentNodeId,
    flags: session.flags,
    creditBalance: session.creditBalance,
    roleplayTurnsRemaining: session.roleplayTurnsRemaining,
    activePersona: session.activePersona,
  };
}
