import { NextResponse } from "next/server";
import {
  getRoleplayStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import {
  getRoleplayHistory,
  isRoleplayPersona,
  type RoleplayPersona,
} from "@/lib/roleplayEngine";
import { toPublicEscalation } from "@/lib/escalationMeter";
import { resolveMediaUrl } from "@/lib/playbackUrls";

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

  let store = getRoleplayStore();
  let history;
  try {
    history = await getRoleplayHistory(store, sessionId, {
      persona,
      limit: Number.isFinite(limit) ? limit : 50,
    });
  } catch (err) {
    console.error("[roleplay/history] neon failed; scaffold fallback", err);
    store = getScaffoldRoleplayStore();
    history = await getRoleplayHistory(store, sessionId, {
      persona,
      limit: Number.isFinite(limit) ? limit : 50,
    });
  }

  const { session, messages, disclosure } = history;

  return NextResponse.json({
    ok: true,
    disclosure,
    session: {
      sessionId: session.sessionId,
      activePersona: session.activePersona,
      memorySummary: session.memorySummary,
      roleplayTurnsRemaining: session.roleplayTurnsRemaining,
      teaseGranted: session.teaseGranted,
      escalationScore: session.escalationScore ?? 0,
    },
    escalation: toPublicEscalation(session.escalationScore ?? 0),
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      persona: m.persona,
      voiceNoteStatus: m.voiceNoteStatus,
      voiceNoteCdnPath: m.voiceNoteCdnPath,
      voiceNoteUrl: m.voiceNoteCdnPath
        ? resolveMediaUrl(m.voiceNoteCdnPath, { isDirectory: false })
        : null,
      createdAt: m.createdAt.toISOString(),
    })),
  });
}
