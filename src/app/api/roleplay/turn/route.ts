import { NextResponse } from "next/server";
import {
  getCreditStore,
  getRoleplayStore,
  getScaffoldCreditStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import {
  ensureScaffoldCredits,
  ensureScaffoldRoleplayMeters,
} from "@/lib/scaffoldMeterSeed";
import { requireAgeGate } from "@/lib/ageGate";
import { getTwoFansStore } from "@/lib/twofansStore";
import {
  isRoleplayPersona,
  runRoleplayTurn,
  type RoleplayPersona,
} from "@/lib/roleplayEngine";

/** grok-4.7 reasoning needs headroom beyond default serverless limits. */
export const maxDuration = 60;

/**
 * POST /api/roleplay/turn
 * Compliance pre-screen → 422; regulated age-gate → 403;
 * FOR UPDATE turn meter + credit hold; optional RunPod voice_note (HMAC).
 * Turn-3 tease exhaustion returns cliffhanger for PaywallModal.
 */
export async function POST(request: Request) {
  let body: {
    sessionId?: string;
    message?: string;
    persona?: string;
    requestVoiceNote?: boolean;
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
  const message = body.message?.trim();
  if (!sessionId || !message) {
    return NextResponse.json(
      { ok: false, error: "missing_fields" },
      { status: 400 },
    );
  }

  let persona: RoleplayPersona | undefined;
  if (body.persona) {
    if (!isRoleplayPersona(body.persona)) {
      return NextResponse.json(
        { ok: false, error: "invalid_persona" },
        { status: 400 },
      );
    }
    persona = body.persona;
  }

  const blocked = await requireAgeGate(request, sessionId);
  if (blocked) return blocked;

  // Prefer Neon when DATABASE_URL is set; soft-fallback to scaffold memory.
  let store = getRoleplayStore();
  let credits = getCreditStore();
  try {
    await ensureScaffoldRoleplayMeters(store, sessionId);
    await ensureScaffoldCredits(credits, sessionId);
  } catch (err) {
    console.error("[roleplay/turn] neon seed failed; scaffold fallback", err);
    store = getScaffoldRoleplayStore();
    credits = getScaffoldCreditStore();
    await ensureScaffoldRoleplayMeters(store, sessionId);
    await ensureScaffoldCredits(credits, sessionId);
  }

  // A paid 2fans unlock is metered by the turn counter only; do not also
  // draw down the shared scaffold credit wallet (voice notes still charge).
  let paidUnlock = false;
  try {
    paidUnlock = Boolean(await getTwoFansStore()?.hasActiveUnlock(sessionId));
  } catch (err) {
    console.error("[roleplay/turn] 2fans unlock lookup failed", err);
  }

  const result = await runRoleplayTurn(
    store,
    credits,
    {
      sessionId,
      message,
      persona,
      requestVoiceNote: Boolean(body.requestVoiceNote),
    },
    { chargeCredits: !paidUnlock },
  );

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error,
        creditsCharged: result.creditsCharged,
        teaseLocked: result.teaseLocked ?? false,
        requires: result.teaseLocked ? "paywall" : undefined,
      },
      { status: result.status },
    );
  }

  return NextResponse.json({
    ok: true,
    userMessage: {
      id: result.userMessage.id,
      role: result.userMessage.role,
      content: result.userMessage.content,
      persona: result.userMessage.persona,
    },
    assistantMessage: {
      id: result.assistantMessage.id,
      role: result.assistantMessage.role,
      content: result.assistantMessage.content,
      persona: result.assistantMessage.persona,
      voiceNoteStatus: result.assistantMessage.voiceNoteStatus,
      voiceNoteJobId: result.assistantMessage.voiceNoteJobId,
    },
    turnsRemaining: result.turnsRemaining,
    balanceCredits: result.balanceCredits,
    disclosure: result.disclosure,
    voiceNoteQueued: result.voiceNoteQueued,
    cliffhanger: result.cliffhanger,
    escalation: result.escalation,
  });
}
