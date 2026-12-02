import { NextResponse } from "next/server";
import {
  getFanvueSignature,
  verifyFanvueSignature,
} from "@/lib/fanvue";
import { siteConfig } from "@/config/siteConfig";

/**
 * Fanvue webhook endpoint.
 *
 * 1) Unsigned verification probe — Fanvue may hit this without signature
 *    during webhook URL setup; respond 200 with probe ack.
 * 2) Signed delivery — require X-Fanvue-Signature HMAC before any Entitlement.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = getFanvueSignature(request.headers);

  // --- Unsigned verification probe ---
  if (!signature) {
    let probe: { type?: string; event?: string } = {};
    try {
      probe = rawBody ? (JSON.parse(rawBody) as typeof probe) : {};
    } catch {
      // Empty or non-JSON probe still gets an ack during setup.
    }

    const isProbe =
      !rawBody ||
      probe.type === "webhook.verification" ||
      probe.type === "ping" ||
      probe.event === "ping" ||
      probe.event === "verification";

    if (isProbe) {
      return NextResponse.json({
        ok: true,
        probe: true,
        message: "fanvue webhook endpoint ready",
      });
    }

    return NextResponse.json(
      { ok: false, error: "missing_signature" },
      { status: 401 },
    );
  }

  // --- Signed delivery ---
  if (!verifyFanvueSignature(rawBody, signature)) {
    return NextResponse.json(
      { ok: false, error: "invalid_signature" },
      { status: 401 },
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  // TODO: map Fanvue event → Entitlement row (sku: siteConfig.pricing.episode1.fanvue.sku).
  // Fanvue AV checkout also sets age_verified on ViewerSession for regulated geos.
  console.info("[fanvue webhook] verified", {
    type: (payload as { type?: string })?.type ?? "unknown",
    sku: siteConfig.pricing.episode1.fanvue.sku,
  });

  return NextResponse.json({ ok: true, received: true });
}

/** Health / probe via GET for webhook URL validation UIs. */
export async function GET() {
  return NextResponse.json({
    ok: true,
    probe: true,
    message: "fanvue webhook endpoint ready",
  });
}
