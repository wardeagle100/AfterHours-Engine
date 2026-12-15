import { NextResponse } from "next/server";
import { requireAgeGate } from "@/lib/ageGate";
import {
  getScaffoldCreditStore,
  getScaffoldFantasyJobStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import { startFantasyStoryboard } from "@/lib/fantasyPipeline";
import { fantasyCreditCost } from "@/lib/escalationMeter";
import {
  distillRoleplayToFantasyPrompt,
  isRoleplayPersona,
  ROLEPLAY_DISTILL_WINDOW,
  type RoleplayPersona,
} from "@/lib/roleplayEngine";

/**
 * POST /api/fantasy/from-roleplay
 * Shared storyboard path (2 credits): distill last 8 roleplay messages + persona
 * into a fantasy prompt, then startFantasyStoryboard.
 */
export async function POST(request: Request) {
  let body: {
    sessionId?: string;
    persona?: string;
    chosenName?: string;
    phoneticKey?: string;
    ttsSpelling?: string;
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
  const chosenName = body.chosenName?.trim();
  if (!sessionId || !chosenName) {
    return NextResponse.json(
      { ok: false, error: "missing_fields" },
      { status: 400 },
    );
  }

  const blocked = await requireAgeGate(request, sessionId);
  if (blocked) return blocked;

  const store = getScaffoldRoleplayStore();
  const session = await store.lockSession(sessionId);
  const personaRaw = body.persona ?? session.activePersona;
  if (!personaRaw || !isRoleplayPersona(personaRaw)) {
    return NextResponse.json(
      { ok: false, error: "persona_required" },
      { status: 400 },
    );
  }
  const persona = personaRaw as RoleplayPersona;

  const messages = await store.listMessages(sessionId, {
    persona,
    limit: ROLEPLAY_DISTILL_WINDOW,
  });
  if (messages.length === 0) {
    return NextResponse.json(
      { ok: false, error: "empty_roleplay_history" },
      { status: 400 },
    );
  }

  const userPrompt = distillRoleplayToFantasyPrompt(
    persona,
    messages.map((m) => ({ role: m.role, content: m.content })),
    session.memorySummary,
  );

  const phoneticKey =
    body.phoneticKey?.trim() || chosenName.toLowerCase();
  const ttsSpelling = body.ttsSpelling?.trim() || chosenName;

  const escalationScore =
    typeof session.escalationScore === "number" ? session.escalationScore : 0;

  const result = await startFantasyStoryboard(
    getScaffoldCreditStore(),
    getScaffoldFantasyJobStore(),
    {
      sessionId,
      userPrompt,
      chosenName,
      phoneticKey,
      ttsSpelling,
    },
    { escalationScore },
  );

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error,
        creditsCharged: result.creditsCharged,
        balanceCredits: result.balanceCredits ?? null,
        distilledPromptPreview: userPrompt.slice(0, 240),
      },
      { status: result.status ?? 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    jobId: result.jobId,
    status: result.status,
    title: result.title,
    scenes: result.scenes,
    balanceCredits: result.balanceCredits,
    creditsCharged: fantasyCreditCost("storyboard", escalationScore),
    persona,
    distilledFromMessages: messages.length,
  });
}
