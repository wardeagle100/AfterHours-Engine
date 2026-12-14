import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isServerOnlyFunnelEvent,
  trackFunnelEventClient,
} from "@/lib/funnelAnalytics";
import { POST } from "./route";

function beacon(body: unknown): Request {
  return new Request("http://localhost/api/analytics/funnel", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/analytics/funnel", () => {
  it("rejects checkout_completed from the public client beacon", async () => {
    const res = await POST(
      beacon({
        event: "checkout_completed",
        props: { sessionKey: "s_abcdef123456", sku: "room-412-ep1-crypto", source: "server" },
      }),
    );
    assert.equal(res.status, 403);
    const json = (await res.json()) as { ok: boolean; error: string };
    assert.equal(json.ok, false);
    assert.equal(json.error, "server_only_event");
  });

  it("rejects checkout_initiated from the public client beacon", async () => {
    const res = await POST(
      beacon({ event: "checkout_initiated", props: { sessionKey: "s_abcdef123456" } }),
    );
    assert.equal(res.status, 403);
  });

  it("still accepts the three client-side funnel events", async () => {
    for (const event of [
      "name_preview_played",
      "ep1_choice_clicked",
      "turn_3_paywall_hit",
    ]) {
      const res = await POST(beacon({ event, props: { sessionKey: "s_abcdef123456" } }));
      assert.equal(res.status, 200, event);
    }
  });

  it("rejects unknown events", async () => {
    const res = await POST(beacon({ event: "email_captured" }));
    assert.equal(res.status, 400);
  });

  it("marks only checkout_completed as server-only", () => {
    assert.equal(isServerOnlyFunnelEvent("checkout_completed"), true);
    assert.equal(isServerOnlyFunnelEvent("ep1_choice_clicked"), false);
  });

  it("client tracker never beacons server-only events", () => {
    const sent: string[] = [];
    const g = globalThis as Record<string, unknown>;
    const prevWindow = g.window;
    const prevNavigator = g.navigator;
    g.window = {};
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { sendBeacon: (url: string) => sent.push(url) },
    });
    g.Blob = globalThis.Blob;
    try {
      trackFunnelEventClient("checkout_completed", { sku: "x" });
      assert.deepEqual(sent, []);
      trackFunnelEventClient("ep1_choice_clicked", { choiceId: "took_key" });
      assert.deepEqual(sent, ["/api/analytics/funnel"]);
    } finally {
      g.window = prevWindow;
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: prevNavigator });
    }
  });
});
