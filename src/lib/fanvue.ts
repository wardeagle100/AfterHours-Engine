import { createHmac, timingSafeEqual } from "crypto";

/**
 * Fanvue webhook HMAC helpers (Experiences + creator payments).
 * Signature header: `t=<unix>,v0=<hex>[,<hex>…]` over `{t}.{rawBody}`.
 * Checkout Links are not used — no checkout_link.* handlers.
 */

export const FANVUE_SIGNATURE_TOLERANCE_SECONDS = 300;

export function getFanvueSignature(headers: Headers): string | null {
  return headers.get("x-fanvue-signature");
}

export type ParsedFanvueSignature = {
  timestamp: string;
  macs: string[];
};

/**
 * Parse `t=<unix>,v0=<mac>[,mac…]`. Bare fields after `v0=` continue the MAC list
 * (secret rotation). Reject missing / repeated `t` or empty MAC list.
 */
export function parseFanvueSignatureHeader(
  signatureHeader: string,
): ParsedFanvueSignature | null {
  let timestamp: string | undefined;
  const macs: string[] = [];
  let key: string | undefined;
  let sawTimestamp = false;

  for (const field of signatureHeader.split(",")) {
    const separator = field.indexOf("=");
    let value: string;
    if (separator !== -1) {
      key = field.slice(0, separator).trim();
      value = field.slice(separator + 1).trim();
    } else {
      value = field.trim();
    }

    if (key === "t") {
      if (sawTimestamp) {
        return null;
      }
      sawTimestamp = true;
      timestamp = value;
    } else if (key === "v0") {
      macs.push(value);
    }
  }

  if (!timestamp || !/^[0-9]+$/.test(timestamp) || macs.length === 0) {
    return null;
  }

  return { timestamp, macs };
}

/**
 * Verify Fanvue webhook signature against raw body.
 * Multi-MAC timingSafeEqual; reject outside ±300s window.
 */
export function verifyFanvueSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  secret = process.env.FANVUE_WEBHOOK_SECRET,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!secret || !signatureHeader) {
    return false;
  }

  const parsed = parseFanvueSignatureHeader(signatureHeader);
  if (!parsed) {
    return false;
  }

  const ts = Number(parsed.timestamp);
  if (Math.abs(nowSeconds - ts) > FANVUE_SIGNATURE_TOLERANCE_SECONDS) {
    return false;
  }

  const body =
    typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
  const expected = createHmac("sha256", secret)
    .update(`${parsed.timestamp}.${body}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");

  return parsed.macs.some((mac) => {
    const provided = Buffer.from(mac, "utf8");
    return (
      provided.length === expectedBuf.length &&
      timingSafeEqual(provided, expectedBuf)
    );
  });
}

/** Creator-profile path remains scaffolded (adult AI OK at 80/20 when verified). */
export function fanvueCreatorProfileUrl(): string | null {
  return process.env.FANVUE_CREATOR_PROFILE_URL ?? null;
}
