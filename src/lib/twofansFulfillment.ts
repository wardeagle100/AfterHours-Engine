/**
 * Shared 2fans fulfilment used by both order polling (/verify) and the signed
 * webhook, so the two paths can race without double-granting: the store is
 * idempotent on orderId and `checkout_completed` fires only on first grant.
 */

import { getPool } from "./db";
import {
  trackFunnelEventServer,
  type FunnelEventName,
  type FunnelEventPayload,
} from "./funnelAnalytics";
import { insertFunnelEvent } from "./pgStores";
import { updateViewerSession } from "./viewerSessionStore";
import { siteConfig } from "@/config/siteConfig";
import {
  externalRefToSessionId,
  isValidExternalRef,
} from "./twofansRef";
import type {
  RefundReason,
  RefundResult,
  TwoFansStore,
} from "./twofansStore";

export type FunnelSink = (payload: FunnelEventPayload) => Promise<void> | void;

export async function defaultFunnelSink(payload: FunnelEventPayload) {
  const pool = getPool();
  if (!pool) return;
  await insertFunnelEvent(pool, {
    eventName: payload.event,
    sessionKey: payload.props.sessionKey,
    sku: payload.props.sku,
    rail: payload.props.rail,
    source: payload.props.source,
    meta: payload.props.meta as Record<string, unknown> | undefined,
  });
}

/** Server-side funnel event: structured log + Neon row, never throws. */
export async function emitServerFunnel(
  event: FunnelEventName,
  sessionId: string,
  extra: { meta?: Record<string, string | number | boolean | null> } = {},
  sink: FunnelSink = defaultFunnelSink,
) {
  const payload = trackFunnelEventServer(event, {
    sessionKey: sessionId,
    sku: siteConfig.payments.twofans.sku,
    rail: "2fans",
    source: "server",
    meta: extra.meta,
  });
  try {
    await sink(payload);
  } catch (err) {
    console.error("[2fans] funnel sink failed", err);
  }
}

export type PaidOrderLike = {
  orderId: string;
  productId: string | null;
  externalRef: string | null;
  amountCents: number | null;
  paidAt: string | null;
};

export type FulfillPaidResult =
  | { outcome: "granted"; sessionId: string; turnsRemaining: number | null }
  | { outcome: "duplicate"; sessionId: string }
  | { outcome: "already_revoked"; sessionId: string }
  | { outcome: "ignored"; reason: "wrong_product" | "bad_external_ref" };

export async function fulfillPaidOrder(
  store: TwoFansStore,
  order: PaidOrderLike,
  opts: {
    dropProductId: string;
    unlockTurns: number;
    funnelSink?: FunnelSink;
  },
): Promise<FulfillPaidResult> {
  if (order.productId !== opts.dropProductId) {
    return { outcome: "ignored", reason: "wrong_product" };
  }
  const sessionId =
    order.externalRef && isValidExternalRef(order.externalRef)
      ? externalRefToSessionId(order.externalRef)
      : null;
  if (!sessionId || !order.externalRef) {
    return { outcome: "ignored", reason: "bad_external_ref" };
  }

  const result = await store.recordPaidOrder({
    orderId: order.orderId,
    sessionId,
    externalRef: order.externalRef.toLowerCase(),
    productId: order.productId,
    amountCents: order.amountCents,
    paidAt: order.paidAt,
    turns: opts.unlockTurns,
  });

  if (result.outcome === "duplicate") return { outcome: "duplicate", sessionId };
  if (result.outcome === "already_revoked") {
    return { outcome: "already_revoked", sessionId };
  }

  updateViewerSession(sessionId, { hasEntitlement: true });
  await emitServerFunnel(
    "checkout_completed",
    sessionId,
    {
      meta: {
        orderId: order.orderId,
        amountCents: order.amountCents,
        turnsGranted: opts.unlockTurns,
      },
    },
    opts.funnelSink,
  );
  return { outcome: "granted", sessionId, turnsRemaining: result.turnsRemaining };
}

export async function fulfillRefundedOrder(
  store: TwoFansStore,
  order: {
    orderId: string;
    productId: string | null;
    externalRef: string | null;
  },
  reason: RefundReason,
  opts: { dropProductId: string },
): Promise<
  | { outcome: "ignored"; reason: "wrong_product" }
  | ({ sessionId: string | null } & RefundResult)
> {
  if (order.productId && order.productId !== opts.dropProductId) {
    return { outcome: "ignored", reason: "wrong_product" };
  }
  const sessionId =
    order.externalRef && isValidExternalRef(order.externalRef)
      ? externalRefToSessionId(order.externalRef)
      : null;
  const result = await store.recordRefund({
    orderId: order.orderId,
    sessionId,
    externalRef: order.externalRef ? order.externalRef.toLowerCase() : null,
    productId: order.productId,
    reason,
  });
  if (result.outcome === "revoked" && sessionId) {
    updateViewerSession(sessionId, { hasEntitlement: false });
  }
  return { sessionId, ...result };
}
