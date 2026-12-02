/**
 * 402 / paywall response shaping — never leak signed media URLs.
 */

import type { SceneNodeGraph, StoryEpisodeGraph } from "./episodeGraph";

export function redactedPaywallPayload(
  episode: StoryEpisodeGraph,
  node: SceneNodeGraph,
  reason: "paywall" | "clickwrap" | "age_gate",
) {
  return {
    ok: false as const,
    error: reason,
    requires: reason,
    redacted: true as const,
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
      id: node.id,
      nodeKey: node.nodeKey,
      title: node.title,
      ratingTier: node.ratingTier,
      paywall: node.paywall,
      // Explicitly omit hlsUrl / ambientUrl / nameStemUrl / spliceCues
    },
  };
}

export function assertNoMediaLeak(payload: Record<string, unknown>): boolean {
  const json = JSON.stringify(payload);
  return (
    !/"hlsUrl"\s*:/.test(json) &&
    !/"ambientUrl"\s*:/.test(json) &&
    !/"nameStemUrl"\s*:/.test(json) &&
    !/"prefixUrl"\s*:/.test(json) &&
    !/"suffixUrl"\s*:/.test(json) &&
    !/bcdn_token=/.test(json)
  );
}
