import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createMemoryRoleplayStore } from "./roleplayEngine";
import { signTwoFansPayload } from "./twofans";
import { sessionIdToExternalRef } from "./twofansRef";
import { createMemoryTwoFansStore } from "./twofansStore";
import { handleTwoFansWebhook } from "./twofansWebhook";
import type { FunnelEventPayload } from "./funnelAnalytics";

const SECRET = "whsec_webhook_test";
const DROP = "cmxmrj5160002c1e4m59506t4";
const SESSION = "123e4567-e89b-42d3-a456-426614174000";
const REF = sessionIdToExternalRef(SESSION)!;
const NOW = 1_800_000_000;
const TURNS = 40;

let roleplay: ReturnType<typeof createMemoryRoleplayStore>;
let store: ReturnType<typeof createMemoryTwoFansStore>;
let funnel: FunnelEventPayload[];

beforeEach(() => {
  roleplay = createMemoryRoleplayStore();
  store = createMemoryTwoFansStore(roleplay);
  funnel = [];
});

function order(over: Record<string, unknown> = {}) {
  return {
    orderId: "ord_1",
    productId: DROP,
    accountId: "acct",
    externalRef: REF,
    amountCents: 799,
    currency: "USD",
    paidAt: "2026-12-13T00:00:00.000Z",
    paidWith: "card",
    status: "paid",
    buyer: { id: null, email: "buyer@example.com", telegramUserId: null, telegramUsername: null },
    ...over,
  };
}

function delivery(
  type: string,
  data: Record<string, unknown>,
  opts: { id?: string; ts?: number; secret?: string; header?: string | null } = {},
) {
  const id = opts.id ?? `evt_${Math.random().toString(16).slice(2)}`;
  const raw = Buffer.from(JSON.stringify({ id, type, created: "2026-12-13T00:00:00.000Z", data }));
  const headers = new Headers({ "2fans-Event-Id": id, "2fans-Event": type });
  const sig =
    opts.header === undefined
      ? signTwoFansPayload(raw, opts.secret ?? SECRET, opts.ts ?? NOW)
      : opts.header;
  if (sig) headers.set("2fans-Signature", sig);
  return { raw, headers, id };
}

async function send(d: ReturnType<typeof delivery>, over: { secret?: string | null; withStore?: boolean } = {}) {
  return handleTwoFansWebhook({
    rawBody: d.raw,
    headers: d.headers,
    secret: over.secret === undefined ? SECRET : over.secret,
    dropProductId: DROP,
    unlockTurns: TURNS,
    store: over.withStore === false ? null : store,
    nowSeconds: NOW,
    funnelSink: (p) => void funnel.push(p),
  });
}

async function turnsOf() {
  return (await roleplay.lockSession(SESSION)).roleplayTurnsRemaining;
}

describe("2fans webhook: fail closed + signature", () => {
  it("returns 503 and grants nothing when the secret is unset", async () => {
    const d = delivery("drop.paid", order());
    const res = await send(d, { secret: null });
    assert.equal(res.status, 503);
    assert.equal(await turnsOf(), 0);
    assert.equal(funnel.length, 0);
  });

  it("rejects missing, malformed and wrong-secret signatures with 401", async () => {
    for (const d of [
      delivery("drop.paid", order(), { header: null }),
      delivery("drop.paid", order(), { header: "t=1,v1=zz" }),
      delivery("drop.paid", order(), { secret: "whsec_wrong" }),
    ]) {
      const res = await send(d);
      assert.equal(res.status, 401);
    }
    assert.equal(await turnsOf(), 0);
  });

  it("rejects replays outside the 300s window", async () => {
    const res = await send(delivery("drop.paid", order(), { ts: NOW - 301 }));
    assert.equal(res.status, 401);
    assert.equal(res.body.error, "stale_timestamp");
    assert.equal(await turnsOf(), 0);
  });

  it("returns 400 for a validly signed non-JSON body", async () => {
    const raw = Buffer.from("not json");
    const headers = new Headers({
      "2fans-Signature": signTwoFansPayload(raw, SECRET, NOW),
      "2fans-Event-Id": "evt_x",
    });
    const res = await handleTwoFansWebhook({
      rawBody: raw, headers, secret: SECRET, dropProductId: DROP,
      unlockTurns: TURNS, store, nowSeconds: NOW,
    });
    assert.equal(res.status, 400);
  });
});

describe("2fans webhook: drop.paid", () => {
  it("unlocks turns once, mirrors the session, and records checkout_completed", async () => {
    const res = await send(delivery("drop.paid", order(), { id: "evt_a" }));
    assert.equal(res.status, 200);
    assert.equal(res.body.action, "grant");
    assert.equal(await turnsOf(), TURNS);
    const state = await roleplay.lockSession(SESSION);
    assert.equal(state.teaseGranted, true);
    assert.equal(funnel.length, 1);
    assert.equal(funnel[0].event, "checkout_completed");
    assert.equal(funnel[0].props.rail, "2fans");
    assert.equal(funnel[0].props.meta?.orderId, "ord_1");
  });

  it("reports an active unlock until the order is refunded", async () => {
    assert.equal(await store.hasActiveUnlock(SESSION), false);
    await send(delivery("drop.paid", order()));
    assert.equal(await store.hasActiveUnlock(SESSION), true);
    await send(delivery("drop.refunded", order({ reason: "refund" })));
    assert.equal(await store.hasActiveUnlock(SESSION), false);
  });

  it("dedupes a redelivered event id", async () => {
    const d = delivery("drop.paid", order(), { id: "evt_dup" });
    assert.equal((await send(d)).status, 200);
    const again = await send(d);
    assert.equal(again.status, 200);
    assert.equal(again.body.duplicate, true);
    assert.equal(await turnsOf(), TURNS);
    assert.equal(funnel.length, 1);
  });

  it("is idempotent on orderId even with a new event id", async () => {
    await send(delivery("drop.paid", order(), { id: "evt_1" }));
    const res = await send(delivery("drop.paid", order(), { id: "evt_2" }));
    assert.equal(res.status, 200);
    assert.equal(await turnsOf(), TURNS);
    assert.equal(funnel.length, 1);
  });

  it("grants separately for a second distinct order", async () => {
    await send(delivery("drop.paid", order()));
    await send(delivery("drop.paid", order({ orderId: "ord_2" })));
    assert.equal(await turnsOf(), TURNS * 2);
  });

  it("ignores other drops, missing refs and non-session refs (still 2xx)", async () => {
    for (const data of [
      order({ productId: "other_drop" }),
      order({ externalRef: null }),
      order({ externalRef: "tg_48213377" }),
    ]) {
      const res = await send(delivery("drop.paid", data));
      assert.equal(res.status, 200);
      assert.equal(res.body.action, "ignore");
    }
    assert.equal(await turnsOf(), 0);
    assert.equal(funnel.length, 0);
  });

  it("returns 503 (retryable) when the ledger is unavailable", async () => {
    const res = await send(delivery("drop.paid", order()), { withStore: false });
    assert.equal(res.status, 503);
  });

  it("acknowledges ping and unrelated events without side effects", async () => {
    assert.equal((await send(delivery("ping", {}))).status, 200);
    const other = await send(delivery("tip.paid", { tipId: "t1" }));
    assert.equal(other.status, 200);
    assert.equal(other.body.ignored, true);
    assert.equal(await turnsOf(), 0);
  });
});

describe("2fans webhook: drop.refunded", () => {
  it("revokes granted turns on refund", async () => {
    await send(delivery("drop.paid", order()));
    const res = await send(
      delivery("drop.refunded", order({ status: "refunded", reason: "refund", refundedAt: "2026-12-13T01:00:00.000Z" })),
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.action, "revoke");
    assert.equal(res.body.outcome, "revoked");
    assert.equal(await turnsOf(), 0);
  });

  it("only revokes what remains (never negative) and keeps other orders' turns", async () => {
    await send(delivery("drop.paid", order()));
    await send(delivery("drop.paid", order({ orderId: "ord_2" })));
    const state = await roleplay.lockSession(SESSION);
    state.roleplayTurnsRemaining = 70;
    await roleplay.saveSession(state);
    await send(delivery("drop.refunded", order({ reason: "chargeback", status: "charged_back" })));
    assert.equal(await turnsOf(), 30);
    await send(delivery("drop.refunded", order({ orderId: "ord_2", reason: "refund" })));
    assert.equal(await turnsOf(), 0);
  });

  it("is idempotent across refund redelivery", async () => {
    await send(delivery("drop.paid", order()));
    await send(delivery("drop.paid", order({ orderId: "ord_2" })));
    const refund = order({ reason: "refund", status: "refunded" });
    await send(delivery("drop.refunded", refund, { id: "evt_r1" }));
    const second = await send(delivery("drop.refunded", refund, { id: "evt_r2" }));
    assert.equal(second.body.outcome, "already_revoked");
    assert.equal(await turnsOf(), TURNS);
  });

  it("a refund that arrives before the paid event blocks the later grant", async () => {
    const early = await send(
      delivery("drop.refunded", order({ reason: "chargeback", status: "charged_back" })),
    );
    assert.equal(early.body.outcome, "tombstoned");
    const late = await send(delivery("drop.paid", order()));
    assert.equal(late.status, 200);
    assert.equal(late.body.action, "ignore");
    assert.equal(await turnsOf(), 0);
    assert.equal(funnel.length, 0);
  });
});
