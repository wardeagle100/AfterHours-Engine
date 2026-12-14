import { NextResponse } from "next/server";
import { getTwoFansConfig } from "@/lib/twofans";
import { getTwoFansStore } from "@/lib/twofansStore";
import { handleTwoFansWebhook } from "@/lib/twofansWebhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 2fans signed webhook (drop.paid / drop.refunded).
 * Public URL: https://www.hush412.com/api/webhooks/2fans (must not redirect).
 * Raw bytes are read first; see src/lib/twofansWebhook.ts for the contract.
 */
export async function POST(request: Request) {
  const rawBody = Buffer.from(await request.arrayBuffer());
  const config = getTwoFansConfig();
  const result = await handleTwoFansWebhook({
    rawBody,
    headers: request.headers,
    secret: config.webhookSecret,
    dropProductId: config.dropProductId,
    unlockTurns: config.unlockTurns,
    store: getTwoFansStore(),
  });
  return NextResponse.json(result.body, { status: result.status });
}
