import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";
import pg from "pg";
import { createPgTwoFansStore } from "./twofansStore";
import { sessionIdToExternalRef } from "./twofansRef";

/**
 * Integration test against a real Postgres with migrations applied.
 * Opt-in: set TEST_DATABASE_URL (never DATABASE_URL, to keep prod safe).
 */
const url = process.env.TEST_DATABASE_URL;

describe("pg two-fans store", { skip: !url }, () => {
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const sessions: string[] = [];
  const orders: string[] = [];
  const events: string[] = [];
  after(async () => {
    await pool.query(`DELETE FROM entitlements WHERE source = '2fans' AND external_ref = ANY($1)`, [orders]);
    await pool.query(`DELETE FROM twofans_orders WHERE order_id = ANY($1)`, [orders]);
    await pool.query(`DELETE FROM twofans_webhook_events WHERE event_id = ANY($1)`, [events]);
    await pool.query(`DELETE FROM viewer_sessions WHERE id = ANY($1::uuid[])`, [sessions]);
    await pool.end();
  });

  function fresh() {
    const sessionId = randomUUID();
    const orderId = `ord_${randomUUID()}`;
    sessions.push(sessionId);
    orders.push(orderId);
    return { sessionId, orderId, externalRef: sessionIdToExternalRef(sessionId)! };
  }
  const turnsOf = async (id: string) =>
    (await pool.query(`SELECT roleplay_turns_remaining AS t, tease_granted AS g FROM viewer_sessions WHERE id=$1`, [id])).rows[0];

  it("grants once per orderId (concurrent calls), soft-creates the session, mirrors entitlements", async () => {
    const store = createPgTwoFansStore(pool);
    const { sessionId, orderId, externalRef } = fresh();
    const input = { orderId, sessionId, externalRef, productId: "p", amountCents: 799, paidAt: null, turns: 30 };
    const results = await Promise.all([store.recordPaidOrder(input), store.recordPaidOrder(input), store.recordPaidOrder(input)]);
    assert.equal(results.filter((r) => r.outcome === "granted").length, 1);
    assert.equal(results.filter((r) => r.outcome === "duplicate").length, 2);
    const row = await turnsOf(sessionId);
    assert.equal(row.t, 30);
    assert.equal(row.g, true);
    assert.equal(await store.hasActiveUnlock(sessionId), true);
    const ent = await pool.query(`SELECT revoked_at FROM entitlements WHERE source='2fans' AND external_ref=$1`, [orderId]);
    assert.equal(ent.rowCount, 1);
    assert.equal(ent.rows[0].revoked_at, null);
  });

  it("refund revokes turns + entitlement; later paid for the same order is blocked", async () => {
    const store = createPgTwoFansStore(pool);
    const { sessionId, orderId, externalRef } = fresh();
    await store.recordPaidOrder({ orderId, sessionId, externalRef, productId: "p", amountCents: 799, paidAt: null, turns: 30 });
    const r1 = await store.recordRefund({ orderId, sessionId, externalRef, productId: "p", reason: "chargeback" });
    assert.deepEqual(r1, { outcome: "revoked", turnsRevoked: 30, turnsRemaining: 0 });
    assert.equal((await turnsOf(sessionId)).t, 0);
    assert.equal(await store.hasActiveUnlock(sessionId), false);
    const ent = await pool.query(`SELECT revoked_at, revoke_reason FROM entitlements WHERE source='2fans' AND external_ref=$1`, [orderId]);
    assert.ok(ent.rows[0].revoked_at);
    assert.equal(ent.rows[0].revoke_reason, "chargeback");
    assert.equal((await store.recordRefund({ orderId, sessionId, externalRef, productId: "p", reason: "refund" })).outcome, "already_revoked");
    const late = await store.recordPaidOrder({ orderId, sessionId, externalRef, productId: "p", amountCents: 799, paidAt: null, turns: 30 });
    assert.equal(late.outcome, "already_revoked");
    assert.equal((await turnsOf(sessionId)).t, 0);
  });

  it("refund before paid leaves a tombstone and never grants", async () => {
    const store = createPgTwoFansStore(pool);
    const { sessionId, orderId, externalRef } = fresh();
    assert.equal((await store.recordRefund({ orderId, sessionId, externalRef, productId: "p", reason: "refund" })).outcome, "tombstoned");
    const late = await store.recordPaidOrder({ orderId, sessionId, externalRef, productId: "p", amountCents: 799, paidAt: null, turns: 30 });
    assert.equal(late.outcome, "already_revoked");
    const row = await pool.query(`SELECT 1 FROM viewer_sessions WHERE id=$1`, [sessionId]);
    assert.equal(row.rowCount, 0);
  });

  it("dedupes webhook event ids", async () => {
    const store = createPgTwoFansStore(pool);
    const eventId = `evt_${randomUUID()}`;
    events.push(eventId);
    assert.equal(await store.hasWebhookEvent(eventId), false);
    assert.equal(await store.recordWebhookEvent({ eventId, eventType: "drop.paid", orderId: null, action: "grant" }), true);
    assert.equal(await store.recordWebhookEvent({ eventId, eventType: "drop.paid", orderId: null, action: "grant" }), false);
    assert.equal(await store.hasWebhookEvent(eventId), true);
  });
});
