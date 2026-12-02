import { createHmac, timingSafeEqual } from "crypto";

/**
 * Fanvue Checkout Links + webhook helpers.
 * Flow: unsigned verification probe → then X-Fanvue-Signature HMAC before Entitlement.
 */

export function getFanvueSignature(headers: Headers): string | null {
  return headers.get("x-fanvue-signature");
}

/**
 * HMAC verification for Fanvue webhooks.
 * Confirm exact signing scheme against Fanvue docs before production.
 */
export function verifyFanvueSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  secret = process.env.FANVUE_WEBHOOK_SECRET,
): boolean {
  if (!secret || !signatureHeader) {
    return false;
  }

  const expected = createHmac("sha256", secret)
    .update(typeof rawBody === "string" ? rawBody : new Uint8Array(rawBody))
    .digest("hex");

  const provided = signatureHeader.replace(/^sha256=/i, "").trim();
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export function fanvueCheckoutUrlForEpisode1(): string | null {
  return process.env.FANVUE_CHECKOUT_LINK_EP1 ?? null;
}
