/**
 * Signed Stripe webhook handler:
 * - checkout.session.completed → grant monthly Room 412 membership + turns
 * - invoice.paid (renewals)    → grant monthly renewal turns
 * - customer.subscription.deleted / charge.refunded → revoke entitlement
 */

import { siteConfig } from "@/config/siteConfig";
import { trackFunnelEventServer } from "./funnelAnalytics";
import {
  isValidUuidSessionId,
  parseStripeCheckoutSession,
  verifyStripeSignature,
} from "./stripe";
import type { StripeStore } from "./stripeStore";

export type StripeWebhookResponse = {
  status: number;
  body: Record<string, unknown>;
};

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

export async function handleStripeWebhook(opts: {
  rawBody: Buffer;
  headers: Pick<Headers, "get">;
  secret: string | null;
  monthlyTurns: number;
  store: StripeStore | null;
  nowSeconds?: number;
}): Promise<StripeWebhookResponse> {
  if (!opts.secret) {
    return {
      status: 503,
      body: { ok: false, error: "webhook_not_configured" },
    };
  }

  const sigHeader = opts.headers.get("stripe-signature");
  const sig = verifyStripeSignature(
    opts.rawBody,
    sigHeader,
    opts.secret,
    opts.nowSeconds,
  );
  if (!sig.ok) {
    return {
      status: 401,
      body: { ok: false, error: "invalid_signature", reason: sig.reason },
    };
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(opts.rawBody.toString("utf8")) as Record<string, unknown>;
  } catch {
    return { status: 400, body: { ok: false, error: "invalid_json" } };
  }

  const eventId = str(event.id);
  const eventType = str(event.type);
  if (!eventId || !eventType) {
    return { status: 400, body: { ok: false, error: "malformed_event" } };
  }

  if (!opts.store) {
    return { status: 503, body: { ok: false, error: "store_unavailable" } };
  }

  if (await opts.store.hasWebhookEvent(eventId)) {
    return { status: 200, body: { ok: true, duplicate: true } };
  }

  const dataObj =
    event.data &&
    typeof event.data === "object" &&
    (event.data as Record<string, unknown>).object &&
    typeof (event.data as Record<string, unknown>).object === "object"
      ? ((event.data as Record<string, unknown>).object as Record<
          string,
          unknown
        >)
      : null;

  if (eventType === "checkout.session.completed" && dataObj) {
    const checkout = parseStripeCheckoutSession(dataObj);
    if (
      !checkout ||
      checkout.paymentStatus !== "paid" ||
      !isValidUuidSessionId(checkout.sessionId)
    ) {
      await opts.store.recordWebhookEvent({
        eventId,
        eventType,
        orderId: checkout?.id ?? null,
        action: "ignore",
      });
      return { status: 200, body: { ok: true, ignored: true } };
    }

    const res = await opts.store.recordPaidSubscription({
      orderId: checkout.id,
      sessionId: checkout.sessionId,
      customerId: checkout.customerId,
      subscriptionId: checkout.subscriptionId,
      amountCents: checkout.amountTotal,
      paidAt: new Date().toISOString(),
      turns: opts.monthlyTurns,
    });

    await opts.store.recordWebhookEvent({
      eventId,
      eventType,
      orderId: checkout.id,
      action: "grant",
    });

    if (res.outcome === "granted") {
      trackFunnelEventServer("checkout_completed", {
        sessionKey: checkout.sessionId,
        sku: siteConfig.payments.stripe.sku,
        rail: "stripe",
        meta: {
          orderId: checkout.id,
          amountCents: checkout.amountTotal,
          turnsGranted: opts.monthlyTurns,
        },
      });
    }

    return {
      status: 200,
      body: {
        ok: true,
        outcome: res.outcome,
        turnsRemaining:
          res.outcome === "granted" ? res.turnsRemaining : undefined,
      },
    };
  }

  if (eventType === "invoice.paid" && dataObj) {
    const invoiceId = str(dataObj.id);
    const billingReason = str(dataObj.billing_reason);
    // Initial checkout is already fulfilled on checkout.session.completed.
    if (!invoiceId || billingReason === "subscription_create") {
      await opts.store.recordWebhookEvent({
        eventId,
        eventType,
        orderId: invoiceId,
        action: "ignore",
      });
      return { status: 200, body: { ok: true, ignored: true } };
    }

    const subDetails =
      dataObj.subscription_details &&
      typeof dataObj.subscription_details === "object"
        ? (dataObj.subscription_details as Record<string, unknown>)
        : null;
    const subMeta =
      subDetails?.metadata && typeof subDetails.metadata === "object"
        ? (subDetails.metadata as Record<string, unknown>)
        : null;
    const sessionId = str(subMeta?.session_id);
    const subscriptionId = str(dataObj.subscription);
    const customerId = str(dataObj.customer);
    const amountPaid =
      typeof dataObj.amount_paid === "number" ? dataObj.amount_paid : null;

    if (!isValidUuidSessionId(sessionId)) {
      await opts.store.recordWebhookEvent({
        eventId,
        eventType,
        orderId: invoiceId,
        action: "ignore",
      });
      return { status: 200, body: { ok: true, ignored: true } };
    }

    const res = await opts.store.recordPaidSubscription({
      orderId: invoiceId,
      sessionId,
      customerId,
      subscriptionId,
      amountCents: amountPaid,
      paidAt: new Date().toISOString(),
      turns: opts.monthlyTurns,
    });

    await opts.store.recordWebhookEvent({
      eventId,
      eventType,
      orderId: invoiceId,
      action: "grant",
    });

    return { status: 200, body: { ok: true, outcome: res.outcome } };
  }

  if (eventType === "customer.subscription.deleted" && dataObj) {
    const subscriptionId = str(dataObj.id);
    const res = subscriptionId
      ? await opts.store.recordRevocation({
          subscriptionId,
          reason: "canceled",
        })
      : { outcome: "not_found" as const };
    await opts.store.recordWebhookEvent({
      eventId,
      eventType,
      orderId: subscriptionId,
      action: "revoke",
    });
    return { status: 200, body: { ok: true, outcome: res.outcome } };
  }

  if (eventType === "charge.refunded" && dataObj) {
    const meta =
      dataObj.metadata && typeof dataObj.metadata === "object"
        ? (dataObj.metadata as Record<string, unknown>)
        : null;
    const checkoutId = str(meta?.checkout_session_id);
    const subscriptionId = str(dataObj.subscription);
    const res = await opts.store.recordRevocation({
      orderId: checkoutId,
      subscriptionId,
      reason: "refund",
    });
    await opts.store.recordWebhookEvent({
      eventId,
      eventType,
      orderId: checkoutId ?? subscriptionId,
      action: "revoke",
    });
    return { status: 200, body: { ok: true, outcome: res.outcome } };
  }

  await opts.store.recordWebhookEvent({
    eventId,
    eventType,
    orderId: null,
    action: "ignore",
  });
  return { status: 200, body: { ok: true, ignored: true } };
}
