import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createMemoryRoleplayStore } from "./roleplayEngine";
import type { TwoFansConfig } from "./twofans";
import { sessionIdToExternalRef } from "./twofansRef";
import { createMemoryTwoFansStore } from "./twofansStore";
import { throttleVerify, verifyTwoFansCheckout } from "./twofansVerify";
import type { FunnelEventPayload } from "./funnelAnalytics";

const SESSION = "223e4567-e89b-42d3-a456-426614174111";
const REF = sessionIdToExternalRef(SESSION)!;
const DROP = "cmxmrj5160002c1e4m59506t4";
const config: TwoFansConfig = {
  apiKey: "dpfn_test",
  dropProductId: DROP,
  buyUrl: `https://2fans.io/buy/${DROP}`,
  webhookSecret: null,
  unlockTurns: 25,
};

let roleplay: ReturnType<typeof createMemoryRoleplayStore>;
let store: ReturnType<typeof createMemoryTwoFansStore>;
let funnel: FunnelEventPayload[];

beforeEach(() => {
  roleplay = createMemoryRoleplayStore();
  store = createMemoryTwoFansStore(roleplay);
  funnel = [];
});

function ordersFetch(orders: unknown[]) {
  return (async () => Response.json({ orders, nextCursor: null })) as unknown as typeof fetch;
}
function o(over: Record<string, unknown> = {}) {
  return { orderId: "ord_v1", productId: DROP, externalRef: REF, status: "paid", amountCents: 799, paidAt: "2026-12-13T00:00:00.000Z", ...over };
}
function run(fetchImpl: typeof fetch, over: Partial<Parameters<typeof verifyTwoFansCheckout>[0]> = {}) {
  return verifyTwoFansCheckout({
    sessionId: SESSION, config, store, fetchImpl,
    funnelSink: (p) => void funnel.push(p), ...over,
  });
}
const turns = async () => (await roleplay.lockSession(SESSION)).roleplayTurnsRemaining;

describe("verifyTwoFansCheckout", () => {
  it("rejects non-UUID sessions before calling 2fans", async () => {
    let called = false;
    const spy = (async () => { called = true; return Response.json({ orders: [] }); }) as unknown as typeof fetch;
    const res = await run(spy, { sessionId: "nope" });
    assert.equal(res.status, 400);
    assert.equal(called, false);
  });

  it("reports pending when no order exists", async () => {
    const res = await run(ordersFetch([]));
    assert.deepEqual(res.body, { ok: true, unlocked: false, state: "pending" });
    assert.equal(await turns(), 0);
  });

  it("unlocks on a paid order, once, and records checkout_completed once per orderId", async () => {
    const first = await run(ordersFetch([o()]));
    assert.equal(first.status, 200);
    assert.ok(first.body.ok && "unlocked" in first.body && first.body.unlocked);
    assert.equal(await turns(), 25);
    const again = await run(ordersFetch([o()]));
    assert.ok(again.body.ok && "unlocked" in again.body && again.body.unlocked);
    if ("newlyGranted" in again.body) assert.equal(again.body.newlyGranted, false);
    assert.equal(await turns(), 25);
    assert.equal(funnel.filter((f) => f.event === "checkout_completed").length, 1);
  });

  it("ignores orders for another drop or another ref", async () => {
    const res = await run(ordersFetch([o({ productId: "other" }), o({ orderId: "x2", externalRef: "f".repeat(32) })]));
    assert.deepEqual(res.body, { ok: true, unlocked: false, state: "pending" });
    assert.equal(await turns(), 0);
  });

  it("does not unlock refunded or charged-back orders and reconciles them", async () => {
    const res = await run(ordersFetch([o({ status: "refunded" }), o({ orderId: "ord_c", status: "charged_back" })]));
    assert.deepEqual(res.body, { ok: true, unlocked: false, state: "refunded" });
    assert.equal(await turns(), 0);
  });

  it("revokes a prior grant when polling later sees the order refunded", async () => {
    await run(ordersFetch([o()]));
    assert.equal(await turns(), 25);
    await run(ordersFetch([o({ status: "refunded" })]));
    assert.equal(await turns(), 0);
  });

  it("shares idempotency with the webhook path (same orderId never double-grants)", async () => {
    await store.recordPaidOrder({
      orderId: "ord_v1", sessionId: SESSION, externalRef: REF, productId: DROP,
      amountCents: 799, paidAt: null, turns: 25,
    });
    await roleplay.grantTurns(SESSION, 0);
    const res = await run(ordersFetch([o()]));
    assert.ok(res.body.ok && "unlocked" in res.body && res.body.unlocked);
    assert.equal(funnel.length, 0);
  });

  it("maps upstream failures to 502 and missing config/store to 503", async () => {
    const bad = (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
    assert.equal((await run(bad)).status, 502);
    assert.equal((await run(ordersFetch([]), { config: { ...config, apiKey: null } })).status, 503);
    assert.equal((await run(ordersFetch([]), { store: null })).status, 503);
  });
});

describe("throttleVerify", () => {
  it("enforces a per-session minimum gap", () => {
    const id = "per-session-throttle";
    assert.equal(throttleVerify(id, 10_000), true);
    assert.equal(throttleVerify(id, 10_500), false);
    assert.equal(throttleVerify(id, 12_001), true);
    assert.equal(throttleVerify("other", 10_500), true);
  });
});
