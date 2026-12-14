import { NextResponse } from "next/server";
import { buildTwoFansCheckoutUrl, getTwoFansConfig } from "@/lib/twofans";
import { emitServerFunnel } from "@/lib/twofansFulfillment";
import { sessionIdToExternalRef } from "@/lib/twofansRef";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function start(sessionId: unknown, status: 302 | 303) {
  const ref = sessionIdToExternalRef(sessionId);
  if (!ref) {
    return NextResponse.json(
      { ok: false, error: "invalid_session" },
      { status: 400 },
    );
  }
  const { buyUrl } = getTwoFansConfig();
  if (!buyUrl) {
    return NextResponse.json(
      { ok: false, error: "checkout_not_configured" },
      { status: 503 },
    );
  }
  await emitServerFunnel("checkout_initiated", String(sessionId).toLowerCase());
  const res = NextResponse.redirect(buildTwoFansCheckoutUrl(buyUrl, ref), status);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

/** GET /api/checkout/2fans?sessionId=<uuid> -> 302 to 2fans guest checkout. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  return start(searchParams.get("sessionId"), 302);
}

/** POST { sessionId } (JSON or form) -> 303 to 2fans guest checkout. */
export async function POST(request: Request) {
  let sessionId: unknown = null;
  const type = request.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      sessionId = ((await request.json()) as { sessionId?: unknown })?.sessionId;
    } else {
      sessionId = (await request.formData()).get("sessionId");
    }
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_body" }, { status: 400 });
  }
  return start(sessionId, 303);
}
