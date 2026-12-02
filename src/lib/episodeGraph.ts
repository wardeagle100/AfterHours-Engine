/**
 * Room 412 Episode 1 graph — mirrors migrations/003_seed_room412_ep1.sql.
 * Scaffold catalog used by playback API + EpisodePlayer (no DB required).
 */

export type SceneChoice = {
  id: string;
  label: string;
  nextNodeId: string;
  flag?: Record<string, string>;
};

export type SceneNodeGraph = {
  id: string;
  nodeKey: string;
  title: string;
  ratingTier: "public_r" | "explicit";
  paywall: boolean;
  hlsPath: string;
  ambientAudioKey: string;
  choices: SceneChoice[];
  spliceCues: Array<{
    id: string;
    atSeconds: number;
    prefixStemKey: string;
    suffixStemKey: string;
    lineId: string;
  }>;
};

export type StoryEpisodeGraph = {
  id: string;
  slug: string;
  seriesId: string;
  title: string;
  episodeNumber: number;
  published: boolean;
  isCustom: boolean;
  entryNodeId: string;
  priceCentsCard: number;
  priceCentsCrypto: number;
  nodes: Record<string, SceneNodeGraph>;
};

export const ROOM_412_EP1: StoryEpisodeGraph = {
  id: "room-412-ep-1",
  slug: "room-412-ep-1",
  seriesId: "room-412",
  title: "Room 412 — Part 1",
  episodeNumber: 1,
  published: true,
  isCustom: false,
  entryNodeId: "bar_intro",
  priceCentsCard: 799,
  priceCentsCrypto: 599,
  nodes: {
    bar_intro: {
      id: "bar_intro",
      nodeKey: "bar_intro",
      title: "Hotel Bar",
      ratingTier: "public_r",
      paywall: false,
      hlsPath: "/episodes/ep1/bar_intro/",
      ambientAudioKey: "/stems/ep1/rain_bar_loop.m4a",
      choices: [
        {
          id: "ordered_drink",
          label: "Order a drink",
          nextNodeId: "elevator_slow",
          flag: { ep1_bar: "ordered_drink" },
        },
        {
          id: "took_key",
          label: "Take the key",
          nextNodeId: "elevator_fast",
          flag: { ep1_bar: "took_key" },
        },
      ],
      spliceCues: [
        {
          id: "ep1_bar_name",
          atSeconds: 18.5,
          prefixStemKey: "/stems/ep1/bar_prefix.m4a",
          suffixStemKey: "/stems/ep1/bar_suffix.m4a",
          lineId: "ep1_bar_name",
        },
      ],
    },
    elevator_slow: {
      id: "elevator_slow",
      nodeKey: "elevator_slow",
      title: "Elevator — Slow Ride",
      ratingTier: "public_r",
      paywall: false,
      hlsPath: "/episodes/ep1/elevator_slow/",
      ambientAudioKey: "/stems/ep1/rain_bar_loop.m4a",
      choices: [
        {
          id: "to_room",
          label: "Follow her to the room",
          nextNodeId: "room_explicit_1",
        },
      ],
      spliceCues: [
        {
          id: "ep1_elevator_name",
          atSeconds: 8.0,
          prefixStemKey: "/stems/ep1/elevator_prefix.m4a",
          suffixStemKey: "/stems/ep1/elevator_suffix.m4a",
          lineId: "ep1_elevator_name",
        },
      ],
    },
    elevator_fast: {
      id: "elevator_fast",
      nodeKey: "elevator_fast",
      title: "Elevator — Fast Ride",
      ratingTier: "public_r",
      paywall: false,
      hlsPath: "/episodes/ep1/elevator_fast/",
      ambientAudioKey: "/stems/ep1/rain_bar_loop.m4a",
      choices: [
        {
          id: "to_room",
          label: "Open the door",
          nextNodeId: "room_explicit_1",
        },
      ],
      spliceCues: [
        {
          id: "ep1_elevator_name_fast",
          atSeconds: 6.0,
          prefixStemKey: "/stems/ep1/elevator_prefix.m4a",
          suffixStemKey: "/stems/ep1/elevator_suffix.m4a",
          lineId: "ep1_elevator_name",
        },
      ],
    },
    room_explicit_1: {
      id: "room_explicit_1",
      nodeKey: "room_explicit_1",
      title: "Room 412",
      ratingTier: "explicit",
      paywall: true,
      hlsPath: "/episodes/ep1/room_explicit_1/",
      ambientAudioKey: "/stems/ep1/room_tone_loop.m4a",
      choices: [],
      spliceCues: [
        {
          id: "ep1_paywall_name",
          atSeconds: 4.0,
          prefixStemKey: "/stems/ep1/room_prefix.m4a",
          suffixStemKey: "/stems/ep1/room_suffix.m4a",
          lineId: "ep1_paywall_name",
        },
      ],
    },
  },
};

const CATALOG: Record<string, StoryEpisodeGraph> = {
  [ROOM_412_EP1.slug]: ROOM_412_EP1,
  [ROOM_412_EP1.id]: ROOM_412_EP1,
};

export function getEpisodeBySlug(slug: string): StoryEpisodeGraph | null {
  return CATALOG[slug] ?? null;
}

export function resolveChoice(
  episode: StoryEpisodeGraph,
  currentNodeId: string,
  choiceId: string,
): { nextNode: SceneNodeGraph; flag?: Record<string, string> } | null {
  const node = episode.nodes[currentNodeId];
  if (!node) return null;
  const choice = node.choices.find((c) => c.id === choiceId);
  if (!choice) return null;
  const nextNode = episode.nodes[choice.nextNodeId];
  if (!nextNode) return null;
  return { nextNode, flag: choice.flag };
}

/** Explicit / paywalled nodes need entitlement + age clickwrap (+ AV if regulated). */
export function canEnterNode(
  node: SceneNodeGraph,
  ctx: {
    hasEntitlement: boolean;
    ageClickwrap: boolean;
    ageVerified: boolean;
    regulated: boolean;
  },
): { allowed: boolean; reason: "ok" | "paywall" | "clickwrap" | "age_gate" } {
  if (!node.paywall && node.ratingTier === "public_r") {
    return { allowed: true, reason: "ok" };
  }
  if (!ctx.ageClickwrap) {
    return { allowed: false, reason: "clickwrap" };
  }
  if (ctx.regulated && !ctx.ageVerified) {
    return { allowed: false, reason: "age_gate" };
  }
  if (!ctx.hasEntitlement) {
    return { allowed: false, reason: "paywall" };
  }
  return { allowed: true, reason: "ok" };
}
