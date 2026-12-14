/**
 * 2fans webhook processing (framework-agnostic so it is unit-testable).
 *
 * Contract (https://2fans.io/developers/webhooks/overview):
 * - verify `2fans-Signature` over the RAW bytes before any JSON parsing
 * - answer 2xx within 5s; non-2xx is retried (8 attempts with backoff)
 * - dedupe on `2fans-Event-Id`; events can repeat and arrive out of order
 *
 * Fail-closed: no secret configured -> 503 and nothing is granted.
 */

import { TWOFANS_REPLAY_WINDOW_SECONDS, verifyTwoFansSignature } from "./twofans";
import {
  fulfillPaidOrder,
  fulfillRefundedOrder,
  type FunnelSink,
} from "./twofansFulfillment";
import type { TwoFansStore, WebhookEventAction } from "./twofansStore";

export type WebhookResult = {
  status: number;
  body: Record<string, unknown>;
};

export type WebhookDeps = {
  rawBody: Buffer;
  headers: Pick<Headers, "get">;
  secret: string | null;
  dropProductId: string | null;
  unlockTurns: number;
  store: TwoFansStore | null;
  nowSeconds?: number;
  funnelSink?: FunnelSink;
};

function asString(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

export async function handleTwoFansWebhook(
  deps: WebhookDeps,
): Promise<WebhookResult> {
  if (!deps.secret) {
    return { status: 503, body: { ok: false, error: "webhook_not_configured" } };
  }

  const sig = verifyTwoFansSignature(
    deps.rawBody,
    deps.headers.get("2fans-Signature"),
    deps.secret,
    deps.nowSeconds,
    TWOFANS_REPLAY_WINDOW_SECONDS,
  );
  if (!sig.ok) {
    return { status: 401, body: { ok: false, error: sig.reason } };
  }

  // Signature is valid from here on; only then is the body parsed.
  let envelope: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(deps.rawBody.toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    envelope = parsed as Record<string, unknown>;
  } catch {
    return { status: 400, body: { ok: false, error: "invalid_json" } };
  }

  const eventId =
    asString(deps.headers.get("2fans-Event-Id")) ?? asString(envelope.id);
  const eventType =
    asString(envelope.type) ?? asString(deps.headers.get("2fans-Event"));
  if (!eventId || !eventType) {
    return { status: 400, body: { ok: false, error: "missing_event_identity" } };
  }

  if (eventType === "ping") {
    return { status: 200, body: { ok: true, ping: true } };
  }

  const data =
    envelope.data && typeof envelope.data === "object"
      ? (envelope.data as Record<string, unknown>)
      : null;
  const isPaid = eventType === "drop.paid";
  const isRefund = eventType === "drop.refunded";

  if (!isPaid && !isRefund) {
    return { status: 200, body: { ok: true, ignored: true, eventType } };
  }

  // Money events need the ledger and a configured drop; otherwise let 2fans retry.
  if (!deps.store || !deps.dropProductId) {
    return { status: 503, body: { ok: false, error: "store_unavailable" } };
  }
  const store = deps.store;
  const orderId = asString(data?.orderId);
  if (!data || !orderId) {
    return { status: 400, body: { ok: false, error: "missing_order_id" } };
  }

  try {
    if (await store.hasWebhookEvent(eventId)) {
      return { status: 200, body: { ok: true, duplicate: true, eventId } };
    }

    let action: WebhookEventAction = "ignore";
    let detail: Record<string, unknown> = {};

    if (isPaid) {
      const status = asString(data.status);
      if (status && status !== "paid") {
        detail = { reason: "status_not_paid" };
      } else {
        const result = await fulfillPaidOrder(
          store,
          {
            orderId,
            productId: asString(data.productId),
            externalRef: asString(data.externalRef),
            amountCents:
              typeof data.amountCents === "number" ? data.amountCents : null,
            paidAt: asString(data.paidAt),
          },
          {
            dropProductId: deps.dropProductId,
            unlockTurns: deps.unlockTurns,
            funnelSink: deps.funnelSink,
          },
        );
        action = result.outcome === "granted" ? "grant" : "ignore";
        detail = { outcome: result.outcome };
      }
    } else {
      const reason =
        asString(data.reason) === "chargeback" ||
        asString(data.status) === "charged_back"
          ? "chargeback"
          : "refund";
      const result = await fulfillRefundedOrder(
        store,
        {
          orderId,
          productId: asString(data.productId),
          externalRef: asString(data.externalRef),
        },
        reason,
        { dropProductId: deps.dropProductId },
      );
      action = result.outcome === "ignored" ? "ignore" : "revoke";
      detail = { outcome: result.outcome, reason };
    }

    // Recorded after the work so a crash mid-way is retried by 2fans; the
    // order ledger makes that retry a no-op.
    const firstTime = await store.recordWebhookEvent({
      eventId,
      eventType,
      orderId,
      action,
    });
    return {
      status: 200,
      body: { ok: true, eventId, duplicate: !firstTime, action, ...detail },
    };
  } catch (err) {
    console.error("[2fans webhook] processing failed", {
      eventId,
      eventType,
      message: err instanceof Error ? err.message : "unknown",
    });
    return { status: 500, body: { ok: false, error: "processing_failed" } };
  }
}
