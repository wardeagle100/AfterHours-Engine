import { NextResponse } from "next/server";
import { getScaffoldRoleplayStore } from "@/lib/fantasyStoreSingleton";
import {
  getRoleplayHistory,
  isRoleplayPersona,
  type RoleplayPersona,
} from "@/lib/roleplayEngine";

/**
 * GET /api/roleplay/history?sessionId=&persona=&limit=
 * Returns transcript + AI disclosure.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId")?.trim();
  if (!sessionId) {
    return NextResponse.json(
      { ok: false, error: "missing_sessionId" },
      { status: 400 },
    );
  }

  const personaRaw = url.searchParams.get("persona");
  let persona: RoleplayPersona | undefined;
  if (personaRaw) {
    if (!isRoleplayPersona(personaRaw)) {
      return NextResponse.json(
        { ok: false, error: "invalid_persona" },
        { status: 400 },
      );
    }
    persona = personaRaw;
  }

  const limitRaw = url.searchParams.get("limit");
  const limit = limitRaw ? Number(limitRaw) : 50;

  const { session, messages, disclosure } = await getRoleplayHistory(
    getScaffoldRoleplayStore(),
    sessionId,
    { persona, limit: Number.isFinite(limit) ? limit : 50 },
  );

  return NextResponse.json({
    ok: true,
    disclosure,
    session: {
      sessionId: session.sessionId,
      activePersona: session.activePersona,
      memorySummary: session.memorySummary,
      roleplayTurnsRemaining: session.roleplayTurnsRemaining,
    },
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      persona: m.persona,
      voiceNoteStatus: m.voiceNoteStatus,
      voiceNoteCdnPath: m.voiceNoteCdnPath,
      createdAt: m.createdAt.toISOString(),
    })),
  });
}
