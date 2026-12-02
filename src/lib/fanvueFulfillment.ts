import { siteConfig } from "../config/siteConfig";
import { matchCreditPackSku } from "./creditPacks";

/**
 * Entitlement grant/revoke scaffolding for Fanvue webhooks.
 * Persist via webhook_events for idempotency (migrations/002).
 * DB client wiring is deferred — functions return structured intents.
 * Credit pack SKUs yield grant_credits instead of episode entitlement.
 */

export type FulfillmentIntent =
  | {
      action: "grant";
      productSku: string;
      externalRef: string;
      clientReferenceId: string | null;
      ageVerifiedVia: "fanvue";
      reason: string;
    }
  | {
      action: "grant_credits";
      productSku: string;
      credits: number;
      externalRef: string;
      clientReferenceId: string | null;
      reason: string;
    }
  | {
      action: "revoke";
      externalRef: string;
      reason: string;
    }
  | {
      action: "ignore";
      reason: string;
    };

/** In-memory idempotency for scaffold / unit tests. */
const processedEventIds = new Set<string>();

export function resetWebhookIdempotencyForTests(): void {
  processedEventIds.clear();
}

export function hasProcessedWebhookEvent(eventId: string): boolean {
  return processedEventIds.has(eventId);
}

export function markWebhookEventProcessed(eventId: string): void {
  processedEventIds.add(eventId);
}

export type FanvueEnvelope = {
  id?: string;
  eventId?: string;
  type?: string;
  data?: Record<string, unknown>;
};

function eventIdOf(envelope: FanvueEnvelope): string | null {
  const id = envelope.id ?? envelope.eventId;
  return typeof id === "string" && id.length > 0 ? id : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function stringField(
  obj: Record<string, unknown> | null,
  key: string,
): string | null {
  const v = obj?.[key];
  return typeof v === "string" && v.length > 0 ? v : null;
}

/**
 * Map body.type (never X-Fanvue-Topic) to grant/revoke/ignore.
 *
 * Grant:
 * - app.experience.action.payment.succeeded
 * - creator.experience_subscription.activated
 * - creator.payment.succeeded when source is post|message
 *
 * Revoke:
 * - app.experience.action.refund.created / dispute.*
 * - creator.experience_subscription.deactivated
 * - creator.refund.created / creator.dispute.*
 */
export function intentFromFanvueEvent(
  envelope: FanvueEnvelope,
): FulfillmentIntent {
  const type = envelope.type ?? "";
  const data = asRecord(envelope.data) ?? {};

  switch (type) {
    case "app.experience.action.payment.succeeded": {
      const purchaseRef =
        stringField(data, "purchase_reference") ??
        stringField(data, "purchaseReference");
      const clientRef =
        stringField(data, "client_reference_id") ??
        stringField(data, "clientReferenceId");
      if (!purchaseRef) {
        return { action: "ignore", reason: "missing_purchase_reference" };
      }
      const skuHint =
        stringField(data, "product_sku") ??
        stringField(data, "sku") ??
        stringField(data, "external_action_id");
      const pack = matchCreditPackSku(skuHint);
      if (pack && pack.rail === "fanvue") {
        return {
          action: "grant_credits",
          productSku: pack.sku,
          credits: pack.credits,
          externalRef: purchaseRef,
          clientReferenceId: clientRef,
          reason: type,
        };
      }
      return {
        action: "grant",
        productSku: siteConfig.pricing.episode1.fanvue.sku,
        externalRef: purchaseRef,
        clientReferenceId: clientRef,
        ageVerifiedVia: "fanvue",
        reason: type,
      };
    }

    case "creator.experience_subscription.activated": {
      const subId = stringField(data, "id");
      const buyer =
        asRecord(data.fan) ??
        asRecord(data.purchaser) ??
        asRecord(data.buyer);
      const clientRef =
        stringField(data, "client_reference_id") ??
        stringField(buyer, "uuid");
      if (!subId) {
        return { action: "ignore", reason: "missing_subscription_id" };
      }
      return {
        action: "grant",
        productSku: siteConfig.pricing.episode1.fanvue.sku,
        externalRef: `exp_sub:${subId}`,
        clientReferenceId: clientRef,
        ageVerifiedVia: "fanvue",
        reason: type,
      };
    }

    case "creator.payment.succeeded": {
      const source = stringField(data, "source");
      if (source !== "post" && source !== "message") {
        return {
          action: "ignore",
          reason: `creator.payment.succeeded source=${source ?? "null"}`,
        };
      }
      const paymentId = stringField(data, "id");
      const purchaser = asRecord(data.purchaser);
      const clientRef =
        stringField(data, "client_reference_id") ??
        stringField(data, "clientReferenceId") ??
        stringField(purchaser, "uuid");
      const postUuid = stringField(data, "post_uuid");
      const messageUuid = stringField(data, "message_uuid");
      if (!paymentId) {
        return { action: "ignore", reason: "missing_payment_id" };
      }
      return {
        action: "grant",
        productSku: siteConfig.pricing.episode1.fanvue.sku,
        externalRef: paymentId,
        clientReferenceId: clientRef ?? postUuid ?? messageUuid,
        ageVerifiedVia: "fanvue",
        reason: `${type}:${source}`,
      };
    }

    case "app.experience.action.refund.created":
    case "app.experience.action.dispute.flagged":
    case "app.experience.action.dispute.created": {
      const purchaseRef =
        stringField(data, "purchase_reference") ??
        stringField(data, "purchaseReference") ??
        stringField(data, "id");
      if (!purchaseRef) {
        return { action: "ignore", reason: "missing_revoke_ref" };
      }
      return { action: "revoke", externalRef: purchaseRef, reason: type };
    }

    case "creator.experience_subscription.deactivated": {
      const subId = stringField(data, "id");
      if (!subId) {
        return { action: "ignore", reason: "missing_subscription_id" };
      }
      return {
        action: "revoke",
        externalRef: `exp_sub:${subId}`,
        reason: type,
      };
    }

    case "creator.refund.created": {
      const paymentId =
        stringField(data, "payment_id") ?? stringField(data, "id");
      if (!paymentId) {
        return { action: "ignore", reason: "missing_payment_id" };
      }
      return { action: "revoke", externalRef: paymentId, reason: type };
    }

    case "creator.dispute.flagged":
    case "creator.dispute.created": {
      const payment = asRecord(data.payment);
      const paymentId =
        stringField(payment, "id") ?? stringField(data, "id");
      if (!paymentId) {
        return { action: "ignore", reason: "missing_payment_id" };
      }
      return { action: "revoke", externalRef: paymentId, reason: type };
    }

    default:
      return { action: "ignore", reason: `unhandled_type:${type || "empty"}` };
  }
}

export function processFanvueEnvelope(envelope: FanvueEnvelope): {
  eventId: string | null;
  duplicate: boolean;
  intent: FulfillmentIntent;
} {
  const eventId = eventIdOf(envelope);
  if (eventId && hasProcessedWebhookEvent(eventId)) {
    return {
      eventId,
      duplicate: true,
      intent: { action: "ignore", reason: "duplicate_event" },
    };
  }

  const intent = intentFromFanvueEvent(envelope);
  if (eventId) {
    markWebhookEventProcessed(eventId);
  }
  return { eventId, duplicate: false, intent };
}
