import { NextResponse } from "next/server";
import { requireAgeGate } from "@/lib/ageGate";
import { fantasyCreditCost } from "@/lib/escalationMeter";
import { startFantasyAnimate } from "@/lib/fantasyPipeline";
import {
  getScaffoldCreditStore,
  getScaffoldFantasyJobStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import { ensureScaffoldRoleplayMeters } from "@/lib/scaffoldMeterSeed";

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

/**
 * POST /api/fantasy/[jobId]/animate
 * Animate credits (8, or 6 at Room 412 Key); job must be awaiting_approval;
 * owner_session isolation. Submits RunPod animate with HMAC webhook `sig`.
 */
export async function POST(request: Request, context: RouteContext) {
  const { jobId } = await context.params;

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
      { ok: false, error: "missing_session" },
      { status: 400 },
    );
  }

  const blocked = await requireAgeGate(request, sessionId);
  if (blocked) return blocked;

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

  const charged = fantasyCreditCost("animate", escalationScore);

  const result = await startFantasyAnimate(
    getScaffoldCreditStore(),
    getScaffoldFantasyJobStore(),
    { jobId, sessionId, escalationScore },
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
    balanceCredits: result.balanceCredits,
    creditsCharged: charged,
  });
}
