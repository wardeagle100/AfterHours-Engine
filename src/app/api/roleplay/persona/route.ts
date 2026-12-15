import { NextResponse } from "next/server";
import { getScaffoldRoleplayStore } from "@/lib/fantasyStoreSingleton";
import { requireAgeGate } from "@/lib/ageGate";
import { ensureScaffoldRoleplayMeters } from "@/lib/scaffoldMeterSeed";
import {
  ESCALATION_LABELS,
  isPersonaUnlocked,
  PersonaLockedError,
  PERSONA_UNLOCK_HINT,
  toPublicEscalation,
  normalizeEscalationScore,
} from "@/lib/escalationMeter";
import {
  AI_DISCLOSURE,
  isRoleplayPersona,
  ROLEPLAY_PERSONAS,
  setRoleplayPersona,
  type RoleplayPersona,
} from "@/lib/roleplayEngine";

const PERSONA_UI_LABELS: Record<RoleplayPersona, string> = {
  hotel_stranger: "Hotel stranger",
  forbidden_ex: "Forbidden ex",
  executive_suite: "Executive suite",
};

const PERSONA_ORDER: RoleplayPersona[] = [
  "hotel_stranger",
  "forbidden_ex",
  "executive_suite",
];

/**
 * GET /api/roleplay/persona — personas with unlock state + AI disclosure.
 * Optional ?sessionId= to reflect that session's Tension/Trust stage.
 * POST /api/roleplay/persona — set active_persona (age-gate 403 if regulated;
 * locked branch → 403 persona_locked).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId")?.trim();
  let score = 0;
  if (sessionId) {
    try {
      const store = getScaffoldRoleplayStore();
      await ensureScaffoldRoleplayMeters(store, sessionId);
      const session = await store.lockSession(sessionId);
      score = normalizeEscalationScore(session.escalationScore);
    } catch {
      score = 0;
    }
  }
  const escalation = toPublicEscalation(score);

  return NextResponse.json({
    ok: true,
    personas: PERSONA_ORDER.map((id) => ({
      id,
      label: PERSONA_UI_LABELS[id],
      unlocked: isPersonaUnlocked(id, escalation.stage),
      unlockHint: PERSONA_UNLOCK_HINT[id],
    })),
    stages: (["stranger", "intimate", "room_412_key"] as const).map((id) => ({
      id,
      label: ESCALATION_LABELS[id],
    })),
    escalation,
    disclosure: AI_DISCLOSURE,
  });
}

export async function POST(request: Request) {
  let body: { sessionId?: string; persona?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  const sessionId = body.sessionId?.trim();
  const personaRaw = body.persona?.trim();
  if (!sessionId || !personaRaw) {
    return NextResponse.json(
      { ok: false, error: "missing_fields" },
      { status: 400 },
    );
  }
  if (!isRoleplayPersona(personaRaw)) {
    return NextResponse.json(
      { ok: false, error: "invalid_persona" },
      { status: 400 },
    );
  }

  const blocked = await requireAgeGate(request, sessionId);
  if (blocked) return blocked;

  try {
    const store = getScaffoldRoleplayStore();
    await ensureScaffoldRoleplayMeters(store, sessionId);
    const session = await setRoleplayPersona(
      store,
      sessionId,
      personaRaw as RoleplayPersona,
    );
    return NextResponse.json({
      ok: true,
      activePersona: session.activePersona,
      escalation: toPublicEscalation(session.escalationScore ?? 0),
      disclosure: AI_DISCLOSURE,
    });
  } catch (err) {
    if (err instanceof PersonaLockedError) {
      return NextResponse.json(
        {
          ok: false,
          error: "persona_locked",
          message: err.message,
          persona: err.persona,
          stage: err.stage,
        },
        { status: 403 },
      );
    }
    const status =
      err && typeof err === "object" && "status" in err
        ? Number((err as { status: number }).status)
        : 400;
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "persona_failed",
      },
      { status: status || 400 },
    );
  }
}
