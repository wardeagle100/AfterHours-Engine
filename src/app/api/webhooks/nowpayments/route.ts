import { NextResponse } from "next/server";
import {
  isPaidStatus,
  verifyNowPaymentsIpn,
  type NowPaymentsIpnPayload,
} from "@/lib/nowpayments";
import { siteConfig } from "@/config/siteConfig";

/**
 * NOWPayments IPN callback.
 * Verifies signature before Entitlement grant.
 * Crypto unlock requires age_verified on the ViewerSession (enforced at grant time).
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

  // TODO: look up ViewerSession by order_id; refuse grant unless age_verified.
  // siteConfig.pricing.episode1.nowpayments.requiresAgeVerified === true
  console.info("[nowpayments ipn] paid stub (requires age_verified)", {
    payment_id: payload.payment_id,
    order_id: payload.order_id,
    sku: siteConfig.pricing.episode1.nowpayments.sku,
    requiresAgeVerified:
      siteConfig.pricing.episode1.nowpayments.requiresAgeVerified,
  });

  return NextResponse.json({ ok: true, received: true });
}
