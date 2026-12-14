/**
 * Order-polling unlock: "did this session's externalRef pay for our drop?"
 * Used by POST /api/checkout/2fans/verify (auto-poll + "I've Paid" button).
 */

import {
  fetchOrdersByExternalRef,
  isPaidOrder,
  isRefundedOrder,
  type TwoFansConfig,
} from "./twofans";
import {
  fulfillPaidOrder,
  fulfillRefundedOrder,
  type FunnelSink,
} from "./twofansFulfillment";
import { sessionIdToExternalRef } from "./twofansRef";
import type { TwoFansStore } from "./twofansStore";

export type VerifyResult =
  | { status: 200; body: { ok: true; unlocked: true; orderId: string; turnsRemaining: number | null; newlyGranted: boolean } }
  | { status: 200; body: { ok: true; unlocked: false; state: "pending" | "refunded" } }
  | { status: 400 | 429 | 502 | 503; body: { ok: false; error: string } };

export async function verifyTwoFansCheckout(deps: {
  sessionId: unknown;
  config: TwoFansConfig;
  store: TwoFansStore | null;
  fetchImpl?: typeof fetch;
  funnelSink?: FunnelSink;
}): Promise<VerifyResult> {
  const ref = sessionIdToExternalRef(deps.sessionId);
  if (!ref) {
    return { status: 400, body: { ok: false, error: "invalid_session" } };
  }
  const { config } = deps;
  if (!config.apiKey || !config.dropProductId) {
    return { status: 503, body: { ok: false, error: "checkout_not_configured" } };
  }
  if (!deps.store) {
    return { status: 503, body: { ok: false, error: "store_unavailable" } };
  }

  const fetched = await fetchOrdersByExternalRef(ref, {
    config,
    fetchImpl: deps.fetchImpl,
  });
  if (!fetched.ok) {
    if (fetched.error === "not_configured") {
      return { status: 503, body: { ok: false, error: "checkout_not_configured" } };
    }
    console.error("[2fans verify] upstream failure", {
      error: fetched.error,
      status: fetched.status ?? null,
    });
    return { status: 502, body: { ok: false, error: fetched.error } };
  }

  // The filter is applied server-side by 2fans; re-check defensively.
  const mine = fetched.orders.filter(
    (o) =>
      o.productId === config.dropProductId &&
      o.externalRef?.toLowerCase() === ref,
  );

  let unlocked: { orderId: string; turnsRemaining: number | null } | null = null;
  let newlyGranted = false;
  let sawRefund = false;

  for (const order of mine) {
    if (isRefundedOrder(order)) {
      sawRefund = true;
      await fulfillRefundedOrder(
        deps.store,
        order,
        order.status === "charged_back" ? "chargeback" : "refund",
        { dropProductId: config.dropProductId },
      );
      continue;
    }
    if (!isPaidOrder(order)) continue;
    const result = await fulfillPaidOrder(deps.store, order, {
      dropProductId: config.dropProductId,
      unlockTurns: config.unlockTurns,
      funnelSink: deps.funnelSink,
    });
    if (result.outcome === "granted") {
      newlyGranted = true;
      unlocked = { orderId: order.orderId, turnsRemaining: result.turnsRemaining };
    } else if (result.outcome === "duplicate" && !unlocked) {
      unlocked = { orderId: order.orderId, turnsRemaining: null };
    }
  }

  if (unlocked) {
    return {
      status: 200,
      body: { ok: true, unlocked: true, orderId: unlocked.orderId, turnsRemaining: unlocked.turnsRemaining, newlyGranted },
    };
  }
  return {
    status: 200,
    body: { ok: true, unlocked: false, state: sawRefund ? "refunded" : "pending" },
  };
}

const lastCall = new Map<string, number>();

/** Per-session floor between upstream calls (protects the 2fans rate budget). */
export function throttleVerify(
  sessionId: string,
  now: number = Date.now(),
  minGapMs = 2000,
): boolean {
  if (lastCall.size > 5000) {
    for (const [k, t] of lastCall) if (now - t > 60_000) lastCall.delete(k);
  }
  const prev = lastCall.get(sessionId);
  if (prev !== undefined && now - prev < minGapMs) return false;
  lastCall.set(sessionId, now);
  return true;
}
