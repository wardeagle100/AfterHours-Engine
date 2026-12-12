import { NextResponse } from "next/server";
import {
  isFunnelEventName,
  isServerOnlyFunnelEvent,
  trackFunnelEventServer,
  type FunnelEventName,
  type FunnelEventProps,
} from "@/lib/funnelAnalytics";
import { getPool } from "@/lib/db";
import { insertFunnelEvent } from "@/lib/pgStores";

/**
 * POST /api/analytics/funnel
 * Client beacon sink — no PII; mirrors server log + optional Neon row.
 */
export async function POST(request: Request) {
  let body: {
    event?: string;
    ts?: string;
    props?: FunnelEventProps;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  const event = body.event?.trim() ?? "";
  if (!isFunnelEventName(event)) {
    return NextResponse.json(
      { ok: false, error: "invalid_event" },
      { status: 400 },
    );
  }

  if (isServerOnlyFunnelEvent(event)) {
    return NextResponse.json(
      { ok: false, error: "server_only_event" },
      { status: 403 },
    );
  }

  const props: FunnelEventProps = {
    ...(body.props ?? {}),
    source: "client",
  };

  const payload = trackFunnelEventServer(event as FunnelEventName, props);

  const pool = getPool();
  if (pool) {
    await insertFunnelEvent(pool, {
      eventName: payload.event,
      sessionKey: payload.props.sessionKey,
      choiceId: payload.props.choiceId,
      sku: payload.props.sku,
      rail: payload.props.rail,
      source: payload.props.source,
      meta: payload.props.meta as Record<string, unknown> | undefined,
    });
  }

  return NextResponse.json({ ok: true, event: payload.event });
}
