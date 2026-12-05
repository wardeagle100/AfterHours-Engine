import { NextResponse } from "next/server";
import {
  getScaffoldRoleplayStore,
  grantRoleplayTeaseTurns,
} from "@/lib/fantasyStoreSingleton";
import { ROLEPLAY_FREE_TEASE_TURNS } from "@/lib/roleplayEngine";
import {
  getViewerSession,
  updateViewerSession,
} from "@/lib/viewerSessionStore";
import { siteConfig } from "@/config/siteConfig";

/**
 * POST /api/roleplay/tease
 * Grant 3 free Room 412 Phone turns after Elena says the viewer's name in Episode 1.
 * Idempotent — second call returns granted:false without topping up.
 */
export async function POST(request: Request) {
  let body: { sessionId?: string; source?: string };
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

  const turns =
    siteConfig.roleplay.freeTeaseTurns ?? ROLEPLAY_FREE_TEASE_TURNS;

  const viewer = getViewerSession(sessionId);
  if (viewer?.flags?.tease_granted === "1") {
    const rp = getScaffoldRoleplayStore();
    const locked = await rp.lockSession(sessionId);
    return NextResponse.json({
      ok: true,
      granted: false,
      turnsRemaining:
        locked.roleplayTurnsRemaining || viewer.roleplayTurnsRemaining,
      alreadyGranted: true,
    });
  }

  let result: { granted: boolean; turnsRemaining: number };
  try {
    result = await grantRoleplayTeaseTurns(sessionId, turns);
  } catch (err) {
    console.error("[tease] grant failed; scaffold fallback", err);
    result = await getScaffoldRoleplayStore().grantTeaseTurns(sessionId, turns);
  }

  // Mirror onto process-local scaffold so same-isolate Phone drawer sees turns.
  const scaffold = getScaffoldRoleplayStore();
  const scaffoldState = await scaffold.lockSession(sessionId);
  if (!scaffoldState.teaseGranted) {
    await scaffold.grantTeaseTurns(sessionId, turns);
  } else if (
    result.granted &&
    scaffoldState.roleplayTurnsRemaining < turns
  ) {
    scaffoldState.roleplayTurnsRemaining = turns;
    scaffoldState.teaseGranted = true;
    await scaffold.saveSession(scaffoldState);
  }

  if (viewer) {
    updateViewerSession(sessionId, {
      roleplayTurnsRemaining: result.turnsRemaining,
      flags: {
        ...viewer.flags,
        tease_granted:
          result.granted || viewer.flags.tease_granted === "1"
            ? "1"
            : "0",
        ep1_name_said: "1",
        tease_source: body.source?.trim() || "ep1_name_splice",
      },
    });
  }

  return NextResponse.json({
    ok: true,
    granted: result.granted,
    turnsRemaining: result.turnsRemaining,
    freeTeaseTurns: turns,
  });
}
