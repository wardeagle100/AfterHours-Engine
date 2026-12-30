import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMemoryRoleplayStore } from "./roleplayEngine";
import {
  createStripeCheckoutSession,
  signStripePayload,
  verifyStripeSignature,
} from "./stripe";
import { createMemoryStripeStore } from "./stripeStore";
import { handleStripeWebhook } from "./stripeWebhook";

const SECRET = "whsec_stripe_test_secret";
const SESSION_ID = "123e4567-e89b-12d3-a456-426614174000";

describe("Stripe signature verification", () => {
  it("accepts valid HMAC-SHA256 signatures and rejects tampered/stale headers", () => {
    const now = 1_800_000_000;
    const body = JSON.stringify({ id: "evt_1", type: "ping" });
    const header = signStripePayload(body, SECRET, now);

    assert.deepEqual(verifyStripeSignature(body, header, SECRET, now), {
      ok: true,
      timestamp: now,
    });
    assert.deepEqual(verifyStripeSignature(body, null, SECRET, now), {
      ok: false,
      reason: "missing_header",
    });
    assert.deepEqual(
      verifyStripeSignature(body, header, "wrong_secret", now),
      { ok: false, reason: "bad_signature" },
    );
    assert.deepEqual(
      verifyStripeSignature(body, header, SECRET, now + 900),
      { ok: false, reason: "stale_timestamp" },
    );
  });
});

describe("createStripeCheckoutSession", () => {
  it("posts inline $12.99/mo subscription when STRIPE_PRICE_ID_MONTHLY is unset", async () => {
    let capturedBody = "";
    const res = await createStripeCheckoutSession({
      sessionId: SESSION_ID,
      origin: "https://www.hush412.com",
      config: {
        secretKey: "sk_test_123",
        webhookSecret: SECRET,
        priceIdMonthly: null,
        monthlyPriceCents: 1299,
        monthlyTurns: 500,
      },
      fetchImpl: async (_url, init) => {
        capturedBody = String(init?.body ?? "");
        return new Response(
          JSON.stringify({
            id: "cs_test_abc123",
            url: "https://checkout.stripe.com/c/pay/cs_test_abc123",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.id, "cs_test_abc123");
      assert.match(res.url, /^https:\/\/checkout\.stripe\.com\//);
    }
    const params = new URLSearchParams(capturedBody);
    assert.equal(params.get("mode"), "subscription");
    assert.equal(params.get("client_reference_id"), SESSION_ID);
    assert.equal(params.get("metadata[session_id]"), SESSION_ID);
    assert.equal(
      params.get("subscription_data[metadata][session_id]"),
      SESSION_ID,
    );
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), "1299");
    assert.equal(
      params.get("line_items[0][price_data][recurring][interval]"),
      "month",
    );
  });
});

describe("Stripe webhook lifecycle", () => {
  it("fails closed (503) when STRIPE_WEBHOOK_SECRET is unset", async () => {
    const roleplay = createMemoryRoleplayStore({ sessionId: SESSION_ID });
    const store = createMemoryStripeStore(roleplay);
    const out = await handleStripeWebhook({
      rawBody: Buffer.from("{}"),
      headers: new Headers(),
      secret: null,
      monthlyTurns: 500,
      store,
    });
    assert.equal(out.status, 503);
  });

  it("grants 500 turns idempotently on checkout.session.completed and revokes on refund", async () => {
    const now = 1_800_000_100;
    const roleplay = createMemoryRoleplayStore({
      sessionId: SESSION_ID,
      roleplayTurnsRemaining: 0,
    });
    const store = createMemoryStripeStore(roleplay);

    const paidPayload = Buffer.from(
      JSON.stringify({
        id: "evt_paid_1",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_live_001",
            payment_status: "paid",
            client_reference_id: SESSION_ID,
            metadata: { session_id: SESSION_ID },
            customer: "cus_001",
            subscription: "sub_001",
            amount_total: 1299,
          },
        },
      }),
    );

    const first = await handleStripeWebhook({
      rawBody: paidPayload,
      headers: new Headers({
        "stripe-signature": signStripePayload(paidPayload, SECRET, now),
      }),
      secret: SECRET,
      monthlyTurns: 500,
      store,
      nowSeconds: now,
    });
    assert.equal(first.status, 200);
    assert.equal(first.body.outcome, "granted");
    assert.equal(await store.hasActiveUnlock(SESSION_ID), true);
    assert.equal(roleplay.getState(SESSION_ID)?.roleplayTurnsRemaining, 500);

    // Duplicate event id is a no-op
    const dup = await handleStripeWebhook({
      rawBody: paidPayload,
      headers: new Headers({
        "stripe-signature": signStripePayload(paidPayload, SECRET, now),
      }),
      secret: SECRET,
      monthlyTurns: 500,
      store,
      nowSeconds: now,
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.body.duplicate, true);
    assert.equal(roleplay.getState(SESSION_ID)?.roleplayTurnsRemaining, 500);

    // Refund revokes unlock and remaining granted turns
    const refundPayload = Buffer.from(
      JSON.stringify({
        id: "evt_refund_1",
        type: "charge.refunded",
        data: {
          object: {
            id: "ch_001",
            subscription: "sub_001",
            metadata: { checkout_session_id: "cs_live_001" },
          },
        },
      }),
    );
    const revoked = await handleStripeWebhook({
      rawBody: refundPayload,
      headers: new Headers({
        "stripe-signature": signStripePayload(refundPayload, SECRET, now),
      }),
      secret: SECRET,
      monthlyTurns: 500,
      store,
      nowSeconds: now,
    });
    assert.equal(revoked.status, 200);
    assert.equal(revoked.body.outcome, "revoked");
    assert.equal(await store.hasActiveUnlock(SESSION_ID), false);
    assert.equal(roleplay.getState(SESSION_ID)?.roleplayTurnsRemaining, 0);
  });
});
