import { NextResponse } from "next/server";
import {
  getScaffoldCreditStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import {
  ensureScaffoldCredits,
  ensureScaffoldRoleplayMeters,
} from "@/lib/scaffoldMeterSeed";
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

  const store = getScaffoldRoleplayStore();
  const credits = getScaffoldCreditStore();
  // Process-local Maps are isolate-scoped; seed here until Neon stores replace scaffold.
  await ensureScaffoldRoleplayMeters(store, sessionId);
  await ensureScaffoldCredits(credits, sessionId);

  const result = await runRoleplayTurn(store, credits, {
    sessionId,
    message,
    persona,
    requestVoiceNote: Boolean(body.requestVoiceNote),
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error,
        creditsCharged: result.creditsCharged,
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
  });
}
