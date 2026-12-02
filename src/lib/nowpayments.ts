import { createHmac, timingSafeEqual } from "crypto";

/**
 * NOWPayments IPN (crypto discount rail).
 * Crypto unlock requires age_verified on the ViewerSession before Entitlement.
 */

export type NowPaymentsIpnPayload = {
  payment_id?: string | number;
  payment_status?: string;
  order_id?: string;
  price_amount?: number;
  price_currency?: string;
  pay_amount?: number;
  pay_currency?: string;
  [key: string]: unknown;
};

/**
 * IPN signature check.
 * Align sorted-JSON HMAC details with NOWPayments IPN docs before production.
 */
export function verifyNowPaymentsIpn(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  secret = process.env.NOWPAYMENTS_IPN_SECRET,
): boolean {
  if (!secret || !signatureHeader) {
    return false;
  }

  const body =
    typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
  const expected = createHmac("sha512", secret).update(body).digest("hex");
  const provided = signatureHeader.trim();
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export function isPaidStatus(status: string | undefined): boolean {
  if (!status) return false;
  return ["finished", "confirmed", "sending"].includes(status.toLowerCase());
}
