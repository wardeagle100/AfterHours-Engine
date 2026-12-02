import { NextResponse } from "next/server";
import {
  isPaidStatus,
  verifyNowPaymentsIpn,
  type NowPaymentsIpnPayload,
} from "@/lib/nowpayments";
import { parseNowPaymentsOrderId } from "@/lib/nowpaymentsOrderId";
import { siteConfig } from "@/config/siteConfig";
import { matchCreditPackSku } from "@/lib/creditPacks";
import { grantCredits } from "@/lib/credits";
import { getScaffoldCreditStore } from "@/lib/fantasyStoreSingleton";
import {
  getViewerSession,
  updateViewerSession,
} from "@/lib/viewerSessionStore";

/**
 * NOWPayments IPN callback.
 * order_id = `${sessionId}` or `${sessionId}:${sku}` (see nowpaymentsOrderId.ts).
 * Verifies signature before Entitlement / credit-pack grant.
 * Crypto unlock requires age_verified on the ViewerSession.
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
  const parsed = parseNowPaymentsOrderId(orderId);
  const sessionId = parsed.sessionId;
  const skuFromOrder =
    parsed.sku ??
    (typeof payload.order_description === "string"
      ? payload.order_description
      : null);

  const pack = matchCreditPackSku(skuFromOrder);
  const ep1Sku = siteConfig.pricing.episode1.nowpayments.sku;
  const isEp1 =
    !pack &&
    (skuFromOrder === null ||
      skuFromOrder === ep1Sku ||
      skuFromOrder === siteConfig.pricing.episode1.sku);

  let creditsGranted: number | null = null;
  let entitlementGranted = false;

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
  } else if (isEp1 && sessionId) {
    const session = getViewerSession(sessionId);
    if (
      siteConfig.pricing.episode1.nowpayments.requiresAgeVerified &&
      session &&
      !session.ageVerified
    ) {
      return NextResponse.json(
        { ok: false, error: "age_verified_required" },
        { status: 403 },
      );
    }
    if (session) {
      updateViewerSession(sessionId, { hasEntitlement: true });
      entitlementGranted = true;
    }
  }

  console.info("[nowpayments ipn] paid", {
    payment_id: payload.payment_id,
    order_id: payload.order_id,
    sessionId,
    sku: pack?.sku ?? (isEp1 ? ep1Sku : skuFromOrder),
    creditsGranted,
    entitlementGranted,
    requiresAgeVerified:
      siteConfig.pricing.episode1.nowpayments.requiresAgeVerified,
  });

  return NextResponse.json({
    ok: true,
    received: true,
    sessionId,
    creditsGranted,
    entitlementGranted,
  });
}
