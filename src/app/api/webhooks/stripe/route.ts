import { NextResponse } from "next/server";
import { getStripeConfig } from "@/lib/stripe";
import { getStripeStore } from "@/lib/stripeStore";
import { handleStripeWebhook } from "@/lib/stripeWebhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe signed webhook (`checkout.session.completed`, `invoice.paid`,
 * `customer.subscription.deleted`, `charge.refunded`).
 * Public URL: https://www.hush412.com/api/webhooks/stripe (must not redirect).
 */
export async function POST(request: Request) {
  const rawBody = Buffer.from(await request.arrayBuffer());
  const config = getStripeConfig();
  const result = await handleStripeWebhook({
    rawBody,
    headers: request.headers,
    secret: config.webhookSecret,
    monthlyTurns: config.monthlyTurns,
    store: getStripeStore(),
  });
  return NextResponse.json(result.body, { status: result.status });
}
