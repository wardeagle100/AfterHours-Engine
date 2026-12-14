import { NextResponse } from "next/server";
import { requireAgeGate } from "@/lib/ageGate";
import { startFantasyStoryboard } from "@/lib/fantasyPipeline";
import {
  getScaffoldCreditStore,
  getScaffoldFantasyJobStore,
} from "@/lib/fantasyStoreSingleton";
import {
  resolvePublicAppUrl,
  resolveRequestOrigin,
} from "@/lib/llmConfig";
import { ensureScaffoldCredits } from "@/lib/scaffoldMeterSeed";

/** grok-4.7 reasoning + structured JSON needs headroom beyond default limits. */
export const maxDuration = 60;

/**
 * POST /api/fantasy/storyboard
 * Reserve 2 credits → compliance + LLM storyboard → RunPod storyboard with HMAC webhook.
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

  const siteUrl = resolveRequestOrigin(request) ?? resolvePublicAppUrl();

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
    { siteUrl },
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
    creditsCharged: 2,
  });
}
