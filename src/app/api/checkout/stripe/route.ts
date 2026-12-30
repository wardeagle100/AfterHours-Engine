import { NextResponse } from "next/server";
import { siteConfig } from "@/config/siteConfig";
import { trackFunnelEventServer } from "@/lib/funnelAnalytics";
import { resolvePublicAppUrl, resolveRequestOrigin } from "@/lib/llmConfig";
import {
  createStripeCheckoutSession,
  getStripeConfig,
  isValidUuidSessionId,
} from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Start a $12.99/mo "Become More Than Friends" Stripe Checkout Session.
 * - POST (JSON `{ sessionId }`) → `{ ok: true, url, checkoutSessionId }`
 * - GET (`?sessionId=...`)      → `303` redirect to hosted Stripe Checkout
 */
export async function POST(request: Request) {
  let body: { sessionId?: string };
  try {
    body = (await request.json()) as { sessionId?: string };
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  const sessionId = body.sessionId?.trim();
  if (!isValidUuidSessionId(sessionId)) {
    return NextResponse.json(
      { ok: false, error: "invalid_session" },
      { status: 400 },
    );
  }

  const config = getStripeConfig();
  if (!config.secretKey) {
    return NextResponse.json(
      { ok: false, error: "stripe_not_configured" },
      { status: 503 },
    );
  }

  const origin = resolveRequestOrigin(request) ?? resolvePublicAppUrl();
  const created = await createStripeCheckoutSession({
    sessionId,
    origin,
    config,
  });

  if (!created.ok) {
    return NextResponse.json(
      { ok: false, error: created.error },
      { status: created.error === "not_configured" ? 503 : 502 },
    );
  }

  trackFunnelEventServer("checkout_initiated", {
    sessionKey: sessionId,
    sku: siteConfig.payments.stripe.sku,
    rail: "stripe",
  });

  return NextResponse.json({
    ok: true,
    url: created.url,
    checkoutSessionId: created.id,
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("sessionId")?.trim();
  if (!isValidUuidSessionId(sessionId)) {
    return NextResponse.json(
      { ok: false, error: "invalid_session" },
      { status: 400 },
    );
  }

  const config = getStripeConfig();
  if (!config.secretKey) {
    return NextResponse.json(
      { ok: false, error: "stripe_not_configured" },
      { status: 503 },
    );
  }

  const origin = resolveRequestOrigin(request) ?? resolvePublicAppUrl();
  const created = await createStripeCheckoutSession({
    sessionId,
    origin,
    config,
  });

  if (!created.ok) {
    return NextResponse.json(
      { ok: false, error: created.error },
      { status: created.error === "not_configured" ? 503 : 502 },
    );
  }

  trackFunnelEventServer("checkout_initiated", {
    sessionKey: sessionId,
    sku: siteConfig.payments.stripe.sku,
    rail: "stripe",
  });

  return NextResponse.redirect(created.url, { status: 303 });
}
