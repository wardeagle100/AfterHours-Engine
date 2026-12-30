import { NextResponse } from "next/server";
import { siteConfig } from "@/config/siteConfig";
import { trackFunnelEventServer } from "@/lib/funnelAnalytics";
import {
  fetchStripeCheckoutSession,
  getStripeConfig,
  isValidUuidSessionId,
} from "@/lib/stripe";
import { getStripeStore } from "@/lib/stripeStore";
import { updateViewerSession } from "@/lib/viewerSessionStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/stripe/verify
 * Instant post-redirect verification when returning from Stripe Checkout with
 * `?stripe_checkout=cs_...`. Idempotent with `checkout.session.completed` webhook.
 */
export async function POST(request: Request) {
  let body: { sessionId?: string; checkoutSessionId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  const sessionId = body.sessionId?.trim();
  const checkoutSessionId = body.checkoutSessionId?.trim();
  if (!isValidUuidSessionId(sessionId)) {
    return NextResponse.json(
      { ok: false, error: "invalid_session" },
      { status: 400 },
    );
  }

  const store = getStripeStore();
  if (!store) {
    return NextResponse.json(
      { ok: false, error: "store_unavailable" },
      { status: 503 },
    );
  }

  // Fast path: webhook already landed and granted this session.
  if (!checkoutSessionId && (await store.hasActiveUnlock(sessionId))) {
    updateViewerSession(sessionId, { hasEntitlement: true });
    return NextResponse.json({ ok: true, unlocked: true });
  }

  if (!checkoutSessionId || !/^cs_[A-Za-z0-9_]+$/.test(checkoutSessionId)) {
    return NextResponse.json({ ok: true, unlocked: false, state: "pending" });
  }

  const config = getStripeConfig();
  const lookup = await fetchStripeCheckoutSession(checkoutSessionId, { config });
  if (!lookup.ok) {
    return NextResponse.json(
      { ok: false, error: lookup.error },
      { status: lookup.error === "not_configured" ? 503 : 502 },
    );
  }

  const { checkout } = lookup;
  if (checkout.sessionId !== sessionId) {
    return NextResponse.json(
      { ok: false, error: "session_mismatch" },
      { status: 403 },
    );
  }

  if (checkout.paymentStatus !== "paid") {
    return NextResponse.json({ ok: true, unlocked: false, state: "pending" });
  }

  const grant = await store.recordPaidSubscription({
    orderId: checkout.id,
    sessionId,
    customerId: checkout.customerId,
    subscriptionId: checkout.subscriptionId,
    amountCents: checkout.amountTotal,
    paidAt: new Date().toISOString(),
    turns: config.monthlyTurns,
  });

  if (grant.outcome === "already_revoked") {
    return NextResponse.json({ ok: true, unlocked: false, state: "refunded" });
  }

  updateViewerSession(sessionId, { hasEntitlement: true });

  if (grant.outcome === "granted") {
    trackFunnelEventServer("checkout_completed", {
      sessionKey: sessionId,
      sku: siteConfig.payments.stripe.sku,
      rail: "stripe",
      meta: {
        orderId: checkout.id,
        amountCents: checkout.amountTotal,
        turnsGranted: config.monthlyTurns,
      },
    });
  }

  return NextResponse.json({
    ok: true,
    unlocked: true,
    turnsRemaining:
      grant.outcome === "granted" ? grant.turnsRemaining : undefined,
  });
}
