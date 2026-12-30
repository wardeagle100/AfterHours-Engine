import { NextResponse } from "next/server";
import {
  canEnterNode,
  getEpisodeBySlug,
  type SceneNodeGraph,
} from "@/lib/episodeGraph";
import { resolveMediaUrl, resolveNameStemUrl } from "@/lib/playbackUrls";
import {
  getAvailableNameStems,
  getNameStemExtension,
  resolveAvailablePhoneticKey,
} from "@/lib/nameStemAvailability";
import { redactedPaywallPayload } from "@/lib/playbackRedaction";
import { hasEffectiveEntitlement } from "@/lib/entitlement";
import { effectiveAgeVerified } from "@/lib/ageVerification";
import { resolveViewerSession } from "@/lib/viewerSessionResolve";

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

  const session = sessionId
    ? await resolveViewerSession(sessionId, request.headers)
    : null;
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

  const hasEntitlement = session ? await hasEffectiveEntitlement(session) : false;

  const gate = canEnterNode(node, {
    hasEntitlement,
    ageClickwrap: Boolean(session?.ageClickwrap),
    ageVerified: Boolean(session && effectiveAgeVerified(session)),
    regulated: Boolean(session?.regulated),
  });

  if (!gate.allowed && gate.reason !== "ok") {
    return NextResponse.json(redactedPaywallPayload(episode, node, gate.reason), {
      status: gate.reason === "paywall" ? 402 : 403,
    });
  }

  const availableStems = await getAvailableNameStems();
  const phoneticKey = resolveAvailablePhoneticKey(
    session?.phoneticKey || "baby",
    availableStems,
  );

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
      // Always sign when BUNNY_TOKEN_* is set — pull zone rejects unsigned URLs.
      hlsUrl: resolveMediaUrl(node.hlsPath, { isDirectory: true }),
      ambientUrl: resolveMediaUrl(node.ambientAudioKey, {
        isDirectory: false,
      }),
      nameStemUrl: resolveNameStemUrl(
        phoneticKey,
        getNameStemExtension(phoneticKey),
      ),
      spliceCues: node.spliceCues.map((c) => ({
        id: c.id,
        atSeconds: c.atSeconds,
        lineId: c.lineId,
        prefixUrl: resolveMediaUrl(c.prefixStemKey, {
          isDirectory: false,
        }),
        suffixUrl: resolveMediaUrl(c.suffixStemKey, {
          isDirectory: false,
        }),
      })),
      choices: node.choices,
    },
    session: session
      ? {
          sessionId: session.sessionId,
          currentNodeId: session.currentNodeId,
          hasEntitlement,
          ageClickwrap: session.ageClickwrap,
          ageVerified: effectiveAgeVerified(session),
          regulated: session.regulated,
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
