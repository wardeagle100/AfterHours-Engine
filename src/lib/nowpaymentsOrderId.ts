/**
 * NOWPayments order_id alignment.
 * Ep1 unlock: `${sessionId}` (plain) or `${sessionId}:${ep1Sku}`
 * Credit packs: `${sessionId}:${packSku}`
 */

import { siteConfig } from "@/config/siteConfig";

export function buildNowPaymentsOrderId(
  sessionId: string,
  sku?: string | null,
): string {
  const sid = sessionId.trim();
  if (!sid) {
    throw new Error("sessionId required for NOWPayments order_id");
  }
  const cleanSku = sku?.trim();
  if (!cleanSku) return sid;
  return `${sid}:${cleanSku}`;
}

export function parseNowPaymentsOrderId(orderId: string | null | undefined): {
  sessionId: string | null;
  sku: string | null;
} {
  if (!orderId || typeof orderId !== "string") {
    return { sessionId: null, sku: null };
  }
  const trimmed = orderId.trim();
  if (!trimmed) return { sessionId: null, sku: null };
  if (!trimmed.includes(":")) {
    return { sessionId: trimmed, sku: null };
  }
  const idx = trimmed.indexOf(":");
  return {
    sessionId: trimmed.slice(0, idx) || null,
    sku: trimmed.slice(idx + 1) || null,
  };
}

/** Ep1 crypto checkout order_id — session-scoped; sku optional for IPN matching. */
export function buildEp1NowPaymentsOrderId(sessionId: string): string {
  return buildNowPaymentsOrderId(
    sessionId,
    siteConfig.pricing.episode1.nowpayments.sku,
  );
}

export function buildCheckoutUrlWithOrderId(
  baseUrl: string,
  orderId: string,
): string {
  if (!baseUrl || baseUrl.startsWith("#")) {
    return `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}order_id=${encodeURIComponent(orderId)}`.replace(
      "#nowpayments?",
      "#nowpayments?",
    );
  }
  try {
    const url = new URL(baseUrl);
    url.searchParams.set("order_id", orderId);
    return url.toString();
  } catch {
    const join = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${join}order_id=${encodeURIComponent(orderId)}`;
  }
}
