import { createHmac, timingSafeEqual } from "crypto";
import { isFanvueCheckoutApproved } from "@/config/siteConfig";

/**
 * Fanvue Checkout Links + webhook helpers.
 * Flow: unsigned verification probe → then X-Fanvue-Signature HMAC before Entitlement.
 *
 * Policy (2026-12-01): adult Checkout Links need prior written approval.
 * Without FANVUE_CHECKOUT_APPROVED, do not expose adult Checkout Link CTAs
 * (Checkout Links would be SFW-only). Creator-profile adult AI path remains OK.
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

/** Adult Checkout Link URL — null unless approval flag is set. */
export function fanvueCheckoutUrlForEpisode1(): string | null {
  if (!isFanvueCheckoutApproved()) {
    return null;
  }
  return process.env.FANVUE_CHECKOUT_LINK_EP1 ?? null;
}

/** Creator-profile path is always scaffolded (adult AI OK at 80/20 when verified). */
export function fanvueCreatorProfileUrl(): string | null {
  return process.env.FANVUE_CREATOR_PROFILE_URL ?? null;
}
