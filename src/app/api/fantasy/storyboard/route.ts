import { NextResponse } from "next/server";
import { requireAgeGate } from "@/lib/ageGate";
import { fantasyCreditCost } from "@/lib/escalationMeter";
import { startFantasyStoryboard } from "@/lib/fantasyPipeline";
import {
  getScaffoldCreditStore,
  getScaffoldFantasyJobStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import {
  resolvePublicAppUrl,
  resolveRequestOrigin,
} from "@/lib/llmConfig";
import {
  ensureScaffoldCredits,
  ensureScaffoldRoleplayMeters,
} from "@/lib/scaffoldMeterSeed";

/** grok-4.7 reasoning + structured JSON needs headroom beyond default limits. */
export const maxDuration = 60;

/**
 * POST /api/fantasy/storyboard
 * Reserve storyboard credits (2, or 1 at Room 412 Key) → compliance + LLM
 * storyboard → RunPod storyboard with HMAC webhook.
 * Hard blocklist / length fail charges 0 credits; LLM reject refunds the hold.
 */
export async function POST(request: Request) {
  let body: {
    sessionId?: string;
    userPrompt?: string;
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
  const userPrompt = body.userPrompt?.trim();
  const chosenName = body.chosenName?.trim();
  const phoneticKey = body.phoneticKey?.trim() || chosenName?.toLowerCase();
  const ttsSpelling = body.ttsSpelling?.trim() || chosenName;

  if (!sessionId || !userPrompt || !chosenName || !phoneticKey || !ttsSpelling) {
    return NextResponse.json(
      { ok: false, error: "missing_fields" },
      { status: 400 },
    );
  }

  const blocked = await requireAgeGate(request, sessionId);
  if (blocked) return blocked;

  const credits = getScaffoldCreditStore();
  // Isolate-local wallets start empty; seed until Neon credit_wallets are wired.
  await ensureScaffoldCredits(credits, sessionId);

  let escalationScore = 0;
  try {
    const roleplay = getScaffoldRoleplayStore();
    await ensureScaffoldRoleplayMeters(roleplay, sessionId);
    const session = await roleplay.lockSession(sessionId);
    escalationScore =
      typeof session.escalationScore === "number" ? session.escalationScore : 0;
  } catch {
    escalationScore = 0;
  }

  const siteUrl = resolveRequestOrigin(request) ?? resolvePublicAppUrl();
  const charged = fantasyCreditCost("storyboard", escalationScore);

  const result = await startFantasyStoryboard(
    credits,
    getScaffoldFantasyJobStore(),
    {
      sessionId,
      userPrompt,
      chosenName,
      phoneticKey,
      ttsSpelling,
    },
    { siteUrl, escalationScore },
  );

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error,
        creditsCharged: result.creditsCharged,
        balanceCredits: result.balanceCredits ?? null,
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
    creditsCharged: charged,
  });
}
