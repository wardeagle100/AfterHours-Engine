import { NextResponse } from "next/server";
import { requireAgeGate } from "@/lib/ageGate";
import {
  getRoleplayStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import { recordStoryHandoff } from "@/lib/roleplayHandoff";
import { RoleplayAgeGateError } from "@/lib/roleplayEngine";
import { ensureScaffoldRoleplayMeters } from "@/lib/scaffoldMeterSeed";

/**
 * POST /api/roleplay/handoff { sessionId, choiceId }
 * Story → Phone handoff: after a whitelisted video choice ("Take the key"),
 * persist Elena's incoming text as the first message of the Phone thread.
 * Same server-side age gate as the Phone; free, idempotent, spends no turn.
 */
export async function POST(request: Request) {
  let body: { sessionId?: string; choiceId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  const sessionId = body.sessionId?.trim();
  const choiceId = body.choiceId?.trim();
  if (!sessionId || !choiceId) {
    return NextResponse.json(
      { ok: false, error: "missing_fields" },
      { status: 400 },
    );
  }

  const blocked = await requireAgeGate(request, sessionId);
  if (blocked) return blocked;

  const run = async (store: ReturnType<typeof getRoleplayStore>) => {
    await ensureScaffoldRoleplayMeters(store, sessionId);
    return recordStoryHandoff(store, sessionId, choiceId);
  };

  let result;
  try {
    try {
      result = await run(getRoleplayStore());
    } catch (err) {
      if (err instanceof RoleplayAgeGateError) throw err;
      console.error("[roleplay/handoff] neon failed; scaffold fallback", err);
      result = await run(getScaffoldRoleplayStore());
    }
  } catch (err) {
    if (err instanceof RoleplayAgeGateError) {
      return NextResponse.json(
        { ok: false, error: "age_verification_required", requires: "age_gate" },
        { status: 403 },
      );
    }
    console.error("[roleplay/handoff] failed", err);
    return NextResponse.json(
      { ok: false, error: "handoff_failed" },
      { status: 500 },
    );
  }

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    created: result.created,
    message: {
      id: result.message.id,
      role: result.message.role,
      content: result.message.content,
      persona: result.message.persona,
    },
    context: {
      choiceId: result.handoff.choiceId,
      persona: result.handoff.persona,
      label: result.handoff.contextLabel,
    },
    escalation: result.escalation,
  });
}
