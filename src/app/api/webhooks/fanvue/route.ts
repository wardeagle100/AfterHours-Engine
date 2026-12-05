import { NextResponse } from "next/server";
import {
  getFanvueSignature,
  verifyFanvueSignature,
} from "@/lib/fanvue";
import {
  processFanvueEnvelope,
  type FanvueEnvelope,
} from "@/lib/fanvueFulfillment";
import { grantCredits } from "@/lib/credits";
import { getScaffoldCreditStore } from "@/lib/fantasyStoreSingleton";
import { trackFunnelEventServer } from "@/lib/funnelAnalytics";
import { getPool } from "@/lib/db";
import { insertFunnelEvent } from "@/lib/pgStores";

/**
 * Fanvue webhook endpoint (Experiences + creator payments; no Checkout Links).
 *
 * Rules:
 * 1) Read raw body first.
 * 2) Unsigned verification probe (`fanvue.webhook.verification` / empty) → 200.
 * 3) Else require X-Fanvue-Signature: t/v0 multi-MAC timingSafeEqual, ±300s.
 * 4) Derive topic from body.type only (never X-Fanvue-Topic).
 * 5) Idempotent via webhook_events / in-memory event id set.
 * 6) Grant: experience payment succeeded, subscription activated,
 *    creator.payment.succeeded (post|message). Revoke: refund/dispute.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = getFanvueSignature(request.headers);

  let envelope: FanvueEnvelope = {};
  try {
    envelope = rawBody ? (JSON.parse(rawBody) as FanvueEnvelope) : {};
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  // --- Unsigned verification probe (answer before signature check) ---
  const isProbe =
    !rawBody ||
    envelope.type === "fanvue.webhook.verification" ||
    envelope.type === "webhook.verification" ||
    envelope.type === "ping";

  if (!signature && isProbe) {
    return NextResponse.json({
      ok: true,
      probe: true,
      message: "fanvue webhook endpoint ready",
    });
  }

  if (!signature) {
    return NextResponse.json(
      { ok: false, error: "missing_signature" },
      { status: 401 },
    );
  }

  if (!verifyFanvueSignature(rawBody, signature)) {
    return NextResponse.json(
      { ok: false, error: "invalid_signature" },
      { status: 401 },
    );
  }

  // body.type only — ignore unauthenticated X-Fanvue-Topic
  const { eventId, duplicate, intent } = processFanvueEnvelope(envelope);

  if (duplicate) {
    return NextResponse.json({
      ok: true,
      duplicate: true,
      eventId,
    });
  }

  // Scaffold: log grant/revoke intent. Wire Postgres webhook_events + entitlements next.
  // Credit packs: grantCredits idempotent on externalRef.
  let creditsGranted: number | null = null;
  if (intent.action === "grant_credits" && intent.clientReferenceId) {
    const result = await grantCredits(
      getScaffoldCreditStore(),
      intent.clientReferenceId,
      intent.credits,
      "pack_purchase",
      `fanvue:${intent.externalRef}`,
    );
    creditsGranted = result.granted ? intent.credits : 0;
  }

  console.info("[fanvue webhook]", {
    eventId,
    type: envelope.type,
    intent,
    creditsGranted,
  });

  if (intent.action === "grant" || intent.action === "grant_credits") {
    const sessionKey = intent.clientReferenceId;
    if (sessionKey) {
      const funnel = trackFunnelEventServer("checkout_completed", {
        sessionKey,
        sku: intent.productSku,
        rail: "fanvue",
        source: "server",
        meta: {
          creditsGranted: creditsGranted ?? 0,
          action: intent.action,
        },
      });
      const pool = getPool();
      if (pool) {
        await insertFunnelEvent(pool, {
          eventName: funnel.event,
          sessionKey: funnel.props.sessionKey,
          sku: funnel.props.sku,
          rail: funnel.props.rail,
          source: funnel.props.source,
          meta: funnel.props.meta as Record<string, unknown> | undefined,
        });
      }
    }
  }

  return NextResponse.json({
    ok: true,
    received: true,
    eventId,
    action: intent.action,
    creditsGranted,
  });
}

/** Health / probe via GET for webhook URL validation UIs. */
export async function GET() {
  return NextResponse.json({
    ok: true,
    probe: true,
    message: "fanvue webhook endpoint ready",
  });
}
