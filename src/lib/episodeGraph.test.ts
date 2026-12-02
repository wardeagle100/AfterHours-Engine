import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canEnterNode,
  getEpisodeBySlug,
  resolveChoice,
  ROOM_412_EP1,
} from "./episodeGraph";
import { resolveMediaUrl, resolveNameStemUrl } from "./playbackUrls";

describe("ROOM_412_EP1 graph (mirrors migration 003)", () => {
  it("seeds slug, pricing, and entry bar_intro", () => {
    assert.equal(ROOM_412_EP1.slug, "room-412-ep-1");
    assert.equal(ROOM_412_EP1.episodeNumber, 1);
    assert.equal(ROOM_412_EP1.published, true);
    assert.equal(ROOM_412_EP1.isCustom, false);
    assert.equal(ROOM_412_EP1.priceCentsCard, 799);
    assert.equal(ROOM_412_EP1.priceCentsCrypto, 599);
    assert.equal(ROOM_412_EP1.entryNodeId, "bar_intro");
    assert.ok(getEpisodeBySlug("room-412-ep-1"));
  });

  it("branches bar_intro → elevators → room_explicit_1", () => {
    const drink = resolveChoice(ROOM_412_EP1, "bar_intro", "ordered_drink");
    assert.equal(drink?.nextNode.id, "elevator_slow");
    assert.equal(drink?.flag?.ep1_bar, "ordered_drink");

    const key = resolveChoice(ROOM_412_EP1, "bar_intro", "took_key");
    assert.equal(key?.nextNode.id, "elevator_fast");

    const toRoom = resolveChoice(ROOM_412_EP1, "elevator_slow", "to_room");
    assert.equal(toRoom?.nextNode.id, "room_explicit_1");
    assert.equal(toRoom?.nextNode.paywall, true);
  });

  it("gates explicit node until clickwrap + entitlement", () => {
    const room = ROOM_412_EP1.nodes.room_explicit_1!;
    assert.equal(
      canEnterNode(room, {
        hasEntitlement: false,
        ageClickwrap: false,
        ageVerified: false,
        regulated: false,
      }).reason,
      "clickwrap",
    );
    assert.equal(
      canEnterNode(room, {
        hasEntitlement: false,
        ageClickwrap: true,
        ageVerified: false,
        regulated: false,
      }).reason,
      "paywall",
    );
    assert.equal(
      canEnterNode(room, {
        hasEntitlement: true,
        ageClickwrap: true,
        ageVerified: false,
        regulated: true,
      }).reason,
      "age_gate",
    );
    assert.equal(
      canEnterNode(room, {
        hasEntitlement: true,
        ageClickwrap: true,
        ageVerified: true,
        regulated: true,
      }).allowed,
      true,
    );
  });

  it("allows public bar_intro without entitlement", () => {
    const bar = ROOM_412_EP1.nodes.bar_intro!;
    assert.equal(
      canEnterNode(bar, {
        hasEntitlement: false,
        ageClickwrap: false,
        ageVerified: false,
        regulated: false,
      }).allowed,
      true,
    );
  });
});

describe("playbackUrls scaffold", () => {
  it("builds CDN playlist URLs without token key", () => {
    const prev = process.env.BUNNY_TOKEN_AUTH_KEY;
    const prevAlias = process.env.BUNNY_TOKEN_KEY;
    delete process.env.BUNNY_TOKEN_AUTH_KEY;
    delete process.env.BUNNY_TOKEN_KEY;
    process.env.BUNNY_CDN_HOST = "cdn.example.b-cdn.net";
    const url = resolveMediaUrl("/episodes/ep1/bar_intro/", { tokenAuth: true });
    assert.match(url, /cdn\.example\.b-cdn\.net/);
    assert.match(url, /playlist\.m3u8/);
    const name = resolveNameStemUrl("bey-bee");
    assert.match(name, /bey-bee\.m4a/);
    if (prev) process.env.BUNNY_TOKEN_AUTH_KEY = prev;
    if (prevAlias) process.env.BUNNY_TOKEN_KEY = prevAlias;
  });
});

describe("hls.js pin", () => {
  it("resolves hls.js 1.7.4 package", async () => {
    const pkg = await import("hls.js/package.json", {
      with: { type: "json" },
    }).catch(async () => {
      // Node may not support import attributes on all paths — fall back.
      const { createRequire } = await import("node:module");
      const require = createRequire(import.meta.url);
      return { default: require("hls.js/package.json") };
    });
    const version = (pkg as { default: { version: string } }).default.version;
    assert.equal(version, "1.7.4");
  });
});
