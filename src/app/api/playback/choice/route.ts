import { NextResponse } from "next/server";
import {
  canEnterNode,
  getEpisodeBySlug,
  resolveChoice,
} from "@/lib/episodeGraph";
import { effectiveAgeVerified } from "@/lib/ageVerification";
import { resolveViewerSession } from "@/lib/viewerSessionResolve";
import { hasEffectiveEntitlement } from "@/lib/entitlement";
import { redactedPaywallPayload } from "@/lib/playbackRedaction";
import {
  assertSessionIsolation,
  updateViewerSession,
} from "@/lib/viewerSessionStore";

/**
 * POST /api/playback/choice
 * Advance graph: { sessionId, slug, choiceId } from current node.
 * Session isolation: cannot advance another session's cursor.
 */
export async function POST(request: Request) {
  let body: {
    sessionId?: string;
    slug?: string;
    choiceId?: string;
    fromNodeId?: string;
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
  const choiceId = body.choiceId?.trim();
  const slug = body.slug?.trim() || "room-412-ep-1";
  if (!sessionId || !choiceId) {
    return NextResponse.json(
      { ok: false, error: "missing_fields" },
      { status: 400 },
    );
  }

  const session = await resolveViewerSession(sessionId, request.headers);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }

  // Isolation: body sessionId must match store key (no cross-session patching).
  if (!assertSessionIsolation(sessionId, session.sessionId)) {
    return NextResponse.json(
      { ok: false, error: "session_isolation" },
      { status: 403 },
    );
  }

  const episode = getEpisodeBySlug(slug);
  if (!episode) {
    return NextResponse.json(
      { ok: false, error: "episode_not_found" },
      { status: 404 },
    );
  }

  const fromNodeId = body.fromNodeId?.trim() || session.currentNodeId;
  const resolved = resolveChoice(episode, fromNodeId, choiceId);
  if (!resolved) {
    return NextResponse.json(
      { ok: false, error: "invalid_choice" },
      { status: 400 },
    );
  }

  const gate = canEnterNode(resolved.nextNode, {
    hasEntitlement: await hasEffectiveEntitlement(session),
    ageClickwrap: session.ageClickwrap,
    ageVerified: effectiveAgeVerified(session),
    regulated: session.regulated,
  });

  if (!gate.allowed && gate.reason !== "ok") {
    return NextResponse.json(
      {
        ...redactedPaywallPayload(episode, resolved.nextNode, gate.reason),
        nextNodeId: resolved.nextNode.id,
      },
      { status: gate.reason === "paywall" ? 402 : 403 },
    );
  }

  const flags = {
    ...session.flags,
    ...(resolved.flag ?? {}),
  };
  const updated = updateViewerSession(sessionId, {
    currentNodeId: resolved.nextNode.id,
    flags,
  });

  return NextResponse.json({
    ok: true,
    nextNodeId: resolved.nextNode.id,
    flag: resolved.flag ?? null,
    session: updated
      ? {
          sessionId: updated.sessionId,
          currentNodeId: updated.currentNodeId,
          flags: updated.flags,
        }
      : null,
  });
}
