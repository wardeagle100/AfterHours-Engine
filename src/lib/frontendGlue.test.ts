import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import {
  assertNoMediaLeak,
  redactedPaywallPayload,
} from "./playbackRedaction";
import { ROOM_412_EP1 } from "./episodeGraph";
import {
  parseAttributionFromSearch,
} from "./attribution";
import {
  applyFirstTouchAttribution,
  assertSessionIsolation,
  createViewerSession,
  getViewerSession,
  resetViewerSessions,
  updateViewerSession,
} from "./viewerSessionStore";
import {
  buildCheckoutUrlWithOrderId,
  buildEp1NowPaymentsOrderId,
  buildNowPaymentsOrderId,
  parseNowPaymentsOrderId,
} from "./nowpaymentsOrderId";
import { siteConfig } from "@/config/siteConfig";

describe("402 redaction", () => {
  it("omits all media URL fields on paywall payload", () => {
    const node = ROOM_412_EP1.nodes.room_explicit_1!;
    const payload = redactedPaywallPayload(ROOM_412_EP1, node, "paywall");
    assert.equal(payload.ok, false);
    assert.equal(payload.redacted, true);
    assert.equal(payload.error, "paywall");
    assert.equal(assertNoMediaLeak(payload as unknown as Record<string, unknown>), true);
    assert.equal(
      "hlsUrl" in (payload.node as object),
      false,
    );
  });
});

describe("session isolation", () => {
  beforeEach(() => {
    resetViewerSessions();
  });

  it("isolates two sessions' cursors and flags", () => {
    const a = createViewerSession({ displayName: "Alex" });
    const b = createViewerSession({ displayName: "Blake" });
    assert.notEqual(a.sessionId, b.sessionId);

    updateViewerSession(a.sessionId, {
      currentNodeId: "elevator_slow",
      flags: { ep1_bar: "ordered_drink" },
    });
    const a2 = getViewerSession(a.sessionId)!;
    const b2 = getViewerSession(b.sessionId)!;
    assert.equal(a2.currentNodeId, "elevator_slow");
    assert.equal(b2.currentNodeId, "bar_intro");
    assert.equal(b2.flags.ep1_bar, undefined);
    assert.equal(assertSessionIsolation(a.sessionId, a2.sessionId), true);
    assert.equal(assertSessionIsolation(a.sessionId, b.sessionId), false);
  });
});

describe("?ref= / utm persistence (first touch)", () => {
  beforeEach(() => {
    resetViewerSessions();
  });

  it("parses ref and utm_source from query string", () => {
    const attrs = parseAttributionFromSearch(
      "?ref=creator42&utm_source=twitter&utmSource=ignored_when_utm_source_present",
    );
    assert.equal(attrs.referredByCode, "creator42");
    assert.equal(attrs.utmSource, "twitter");
  });

  it("stores attribution on create and keeps first-touch", () => {
    const s = createViewerSession({
      displayName: "Alex",
      referredByCode: "partner-a",
      utmSource: "reddit",
    });
    assert.equal(s.referredByCode, "partner-a");
    assert.equal(s.utmSource, "reddit");

    // Later attribution must not overwrite
    const again = applyFirstTouchAttribution(s.sessionId, {
      referredByCode: "partner-b",
      utmSource: "tiktok",
    });
    assert.equal(again?.referredByCode, "partner-a");
    assert.equal(again?.utmSource, "reddit");

    // Empty first-touch can still be filled
    const blank = createViewerSession({ displayName: "Casey" });
    const filled = applyFirstTouchAttribution(blank.sessionId, {
      referredByCode: "late-ref",
      utmSource: "email",
    });
    assert.equal(filled?.referredByCode, "late-ref");
    assert.equal(filled?.utmSource, "email");
  });
});

describe("NOWPayments order_id alignment", () => {
  it("builds and parses session:sku order ids", () => {
    const sessionId = "sess-abc";
    const sku = siteConfig.pricing.episode1.nowpayments.sku;
    const orderId = buildNowPaymentsOrderId(sessionId, sku);
    assert.equal(orderId, `${sessionId}:${sku}`);

    const parsed = parseNowPaymentsOrderId(orderId);
    assert.equal(parsed.sessionId, sessionId);
    assert.equal(parsed.sku, sku);

    const plain = parseNowPaymentsOrderId(sessionId);
    assert.equal(plain.sessionId, sessionId);
    assert.equal(plain.sku, null);

    const ep1 = buildEp1NowPaymentsOrderId(sessionId);
    assert.equal(ep1, `${sessionId}:${sku}`);

    const checkout = buildCheckoutUrlWithOrderId(
      "https://nowpayments.io/pay?iid=1",
      ep1,
    );
    assert.match(checkout, /order_id=/);
    assert.ok(checkout.includes(encodeURIComponent(ep1)));
  });
});
