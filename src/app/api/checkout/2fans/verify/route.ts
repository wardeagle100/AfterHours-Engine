import { NextResponse } from "next/server";
import { getTwoFansConfig } from "@/lib/twofans";
import { getTwoFansStore } from "@/lib/twofansStore";
import { sessionIdToExternalRef } from "@/lib/twofansRef";
import { throttleVerify, verifyTwoFansCheckout } from "@/lib/twofansVerify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { sessionId } — poll 2fans orders for this session's externalRef and
 * unlock Room 412 turns idempotently (keyed by orderId) when a paid,
 * non-refunded order exists for TWOFANS_DROP_PRODUCT_ID.
 */
export async function POST(request: Request) {
  let sessionId: unknown = null;
  try {
    const body = (await request.json()) as { sessionId?: unknown };
    sessionId = body?.sessionId;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  if (!sessionIdToExternalRef(sessionId)) {
    return NextResponse.json({ ok: false, error: "invalid_session" }, { status: 400 });
  }
  if (!throttleVerify(String(sessionId).toLowerCase())) {
    return NextResponse.json(
      { ok: false, error: "slow_down" },
      { status: 429, headers: { "Retry-After": "2" } },
    );
  }

  const result = await verifyTwoFansCheckout({
    sessionId,
    config: getTwoFansConfig(),
    store: getTwoFansStore(),
  });
  return NextResponse.json(result.body, { status: result.status });
}
