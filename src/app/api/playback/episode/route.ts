import { NextResponse } from "next/server";
import {
  canEnterNode,
  getEpisodeBySlug,
  type SceneNodeGraph,
} from "@/lib/episodeGraph";
import { resolveMediaUrl, resolveNameStemUrl } from "@/lib/playbackUrls";
import { redactedPaywallPayload } from "@/lib/playbackRedaction";
import { getViewerSession } from "@/lib/viewerSessionStore";

/**
 * GET /api/playback/episode?slug=&sessionId=&nodeId=
 * Returns signed HLS + ambient + splice cue URLs for the current (or requested) node.
 * 402/403 responses redact all media URLs.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = url.searchParams.get("slug")?.trim() || "room-412-ep-1";
  const sessionId = url.searchParams.get("sessionId")?.trim();
  const nodeIdParam = url.searchParams.get("nodeId")?.trim();

  const episode = getEpisodeBySlug(slug);
  if (!episode) {
    return NextResponse.json(
      { ok: false, error: "episode_not_found" },
      { status: 404 },
    );
  }

  const session = sessionId ? getViewerSession(sessionId) : null;
  if (sessionId && !session) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }

  const nodeId = nodeIdParam || session?.currentNodeId || episode.entryNodeId;
  const node = episode.nodes[nodeId];
  if (!node) {
    return NextResponse.json(
      { ok: false, error: "node_not_found" },
      { status: 404 },
    );
  }

  const gate = canEnterNode(node, {
    hasEntitlement: Boolean(session?.hasEntitlement),
    ageClickwrap: Boolean(session?.ageClickwrap),
    ageVerified: Boolean(session?.ageVerified),
    regulated: Boolean(session?.regulated),
  });

  if (!gate.allowed && gate.reason !== "ok") {
    return NextResponse.json(redactedPaywallPayload(episode, node, gate.reason), {
      status: gate.reason === "paywall" ? 402 : 403,
    });
  }

  const tokenAuth = node.ratingTier === "explicit";
  const phoneticKey = session?.phoneticKey || "baby";

  return NextResponse.json({
    ok: true,
    episode: {
      id: episode.id,
      slug: episode.slug,
      title: episode.title,
      episodeNumber: episode.episodeNumber,
      entryNodeId: episode.entryNodeId,
      priceCentsCard: episode.priceCentsCard,
      priceCentsCrypto: episode.priceCentsCrypto,
    },
    node: {
      ...publicNodeMeta(node),
      hlsUrl: resolveMediaUrl(node.hlsPath, { tokenAuth, isDirectory: true }),
      ambientUrl: resolveMediaUrl(node.ambientAudioKey, {
        tokenAuth: false,
        isDirectory: false,
      }),
      nameStemUrl: resolveNameStemUrl(phoneticKey),
      spliceCues: node.spliceCues.map((c) => ({
        id: c.id,
        atSeconds: c.atSeconds,
        lineId: c.lineId,
        prefixUrl: resolveMediaUrl(c.prefixStemKey, {
          tokenAuth: false,
          isDirectory: false,
        }),
        suffixUrl: resolveMediaUrl(c.suffixStemKey, {
          tokenAuth: false,
          isDirectory: false,
        }),
      })),
      choices: node.choices,
    },
    session: session
      ? {
          sessionId: session.sessionId,
          currentNodeId: session.currentNodeId,
          hasEntitlement: session.hasEntitlement,
          ageClickwrap: session.ageClickwrap,
          ageVerified: session.ageVerified,
        }
      : null,
  });
}

function publicNodeMeta(node: SceneNodeGraph) {
  return {
    id: node.id,
    nodeKey: node.nodeKey,
    title: node.title,
    ratingTier: node.ratingTier,
    paywall: node.paywall,
  };
}
