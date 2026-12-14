import { NextResponse } from "next/server";
import { getScaffoldRoleplayStore } from "@/lib/fantasyStoreSingleton";
import { requireAgeGate } from "@/lib/ageGate";
import { ensureScaffoldRoleplayMeters } from "@/lib/scaffoldMeterSeed";
import {
  AI_DISCLOSURE,
  isRoleplayPersona,
  ROLEPLAY_PERSONAS,
  setRoleplayPersona,
  type RoleplayPersona,
} from "@/lib/roleplayEngine";

/**
 * GET /api/roleplay/persona — list three locked personas + AI disclosure.
 * POST /api/roleplay/persona — set active_persona (age-gate 403 if regulated).
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    personas: ROLEPLAY_PERSONAS.map((id) => ({
      id,
      label: id.replace(/_/g, " "),
    })),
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
      disclosure: AI_DISCLOSURE,
    });
  } catch (err) {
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
