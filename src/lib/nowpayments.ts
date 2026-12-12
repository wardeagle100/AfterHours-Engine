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

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value && typeof value === "object") {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
        return acc;
      }, {});
  }
  return value;
}

function safeHexEqual(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided.trim().toLowerCase(), "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/**
 * IPN signature check.
 * NOWPayments signs HMAC-SHA512 over the JSON body with keys sorted
 * alphabetically (recursively); the raw body is also accepted for test tooling.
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

  const candidates = [body];
  try {
    candidates.unshift(JSON.stringify(sortKeysDeep(JSON.parse(body))));
  } catch {
    /* non-JSON body: raw-body check only */
  }

  return candidates.some((candidate) =>
    safeHexEqual(
      createHmac("sha512", secret).update(candidate).digest("hex"),
      signatureHeader,
    ),
  );
}

export function isPaidStatus(status: string | undefined): boolean {
  if (!status) return false;
  return ["finished", "confirmed", "sending"].includes(status.toLowerCase());
}
