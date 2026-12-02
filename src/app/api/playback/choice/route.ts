import { NextResponse } from "next/server";
import {
  canEnterNode,
  getEpisodeBySlug,
  resolveChoice,
} from "@/lib/episodeGraph";
import { getViewerSession, updateViewerSession } from "@/lib/viewerSessionStore";

/**
 * POST /api/playback/choice
 * Advance graph: { sessionId, slug, choiceId } from current node.
 * Returns next node id or paywall/age-gate block.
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

  const session = getViewerSession(sessionId);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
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
    hasEntitlement: session.hasEntitlement,
    ageClickwrap: session.ageClickwrap,
    ageVerified: session.ageVerified,
    regulated: session.regulated,
  });

  if (!gate.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: gate.reason,
        nextNodeId: resolved.nextNode.id,
        paywall: resolved.nextNode.paywall,
        requires: gate.reason,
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
