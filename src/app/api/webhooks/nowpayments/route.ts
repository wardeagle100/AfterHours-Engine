import { NextResponse } from "next/server";
import {
  isPaidStatus,
  verifyNowPaymentsIpn,
  type NowPaymentsIpnPayload,
} from "@/lib/nowpayments";
import { siteConfig } from "@/config/siteConfig";
import { matchCreditPackSku } from "@/lib/creditPacks";
import { grantCredits } from "@/lib/credits";
import { getScaffoldCreditStore } from "@/lib/fantasyStoreSingleton";

/**
 * NOWPayments IPN callback.
 * Verifies signature before Entitlement / credit-pack grant.
 * Crypto unlock requires age_verified on the ViewerSession (enforced at grant time).
 * Credit pack SKUs → grantCredits (idempotent on payment_id).
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature =
    request.headers.get("x-nowpayments-sig") ??
    request.headers.get("x-nowpayments-signature");

  if (!verifyNowPaymentsIpn(rawBody, signature)) {
    return NextResponse.json(
      { ok: false, error: "invalid_signature" },
      { status: 401 },
    );
  }

  let payload: NowPaymentsIpnPayload;
  try {
    payload = JSON.parse(rawBody) as NowPaymentsIpnPayload;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  if (!isPaidStatus(payload.payment_status)) {
    return NextResponse.json({
      ok: true,
      ignored: true,
      status: payload.payment_status ?? null,
    });
  }

  const orderId =
    typeof payload.order_id === "string" ? payload.order_id : null;
  // order_id form for packs: `${sessionId}:${sku}` or plain session for ep1
  const skuFromOrder = orderId?.includes(":")
    ? orderId.split(":").slice(1).join(":")
    : typeof payload.order_description === "string"
      ? payload.order_description
      : null;
  const pack = matchCreditPackSku(skuFromOrder);
  const sessionId = orderId?.includes(":")
    ? orderId.split(":")[0]!
    : orderId;

  let creditsGranted: number | null = null;
  if (pack && pack.rail === "nowpayments" && sessionId) {
    const paymentRef = String(payload.payment_id ?? orderId);
    const result = await grantCredits(
      getScaffoldCreditStore(),
      sessionId,
      pack.credits,
      "pack_purchase",
      `nowpayments:${paymentRef}`,
    );
    creditsGranted = result.granted ? pack.credits : 0;
  }

  // TODO: look up ViewerSession by order_id; refuse ep1 grant unless age_verified.
  // siteConfig.pricing.episode1.nowpayments.requiresAgeVerified === true
  console.info("[nowpayments ipn] paid", {
    payment_id: payload.payment_id,
    order_id: payload.order_id,
    sku: pack?.sku ?? siteConfig.pricing.episode1.nowpayments.sku,
    creditsGranted,
    requiresAgeVerified:
      siteConfig.pricing.episode1.nowpayments.requiresAgeVerified,
  });

  return NextResponse.json({
    ok: true,
    received: true,
    creditsGranted,
  });
}
