"use client";

import { siteConfig, getCheckoutFlags } from "@/config/siteConfig";
import {
  buildCheckoutUrlWithOrderId,
  buildEp1NowPaymentsOrderId,
} from "@/lib/nowpaymentsOrderId";

type CheckoutCtaProps = {
  sessionId?: string | null;
};

/**
 * Default live checkout is 2fans (see TwoFansCheckout). NOWPayments is hidden
 * unless re-enabled in getCheckoutFlags (blocked for US owners).
 * Fanvue = Experiences + OAuth (Checkout Links removed).
 * order_id aligned to `${sessionId}:${ep1Sku}` when sessionId present.
 */
export function CheckoutCta({ sessionId }: CheckoutCtaProps) {
  const flags = getCheckoutFlags();
  const { nowpayments, fanvue, intro } = siteConfig.pricing.episode1;
  const baseNowUrl = process.env.NEXT_PUBLIC_NOWPAYMENTS_CHECKOUT_URL_EP1
    ?? process.env.NOWPAYMENTS_CHECKOUT_URL_EP1
    ?? "#nowpayments";
  const nowUrl = sessionId
    ? buildCheckoutUrlWithOrderId(
        baseNowUrl,
        buildEp1NowPaymentsOrderId(sessionId),
      )
    : baseNowUrl;
  const creatorUrl = process.env.NEXT_PUBLIC_FANVUE_CREATOR_PROFILE_URL
    ?? process.env.FANVUE_CREATOR_PROFILE_URL
    ?? "/api/auth/fanvue";

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">{intro.label}</p>

      {flags.nowpaymentsEnabled ? (
        <>
        <a
          href={nowUrl}
          className="flex w-full items-center justify-between rounded-md bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-900 hover:bg-white"
          data-order-id={
            sessionId ? buildEp1NowPaymentsOrderId(sessionId) : undefined
          }
        >
          <span>{nowpayments.label}</span>
          <span>${nowpayments.priceUsd.toFixed(2)}</span>
        </a>
        <p className="text-xs text-zinc-500">
          Default live checkout · {nowpayments.currencies.join(" / ")} · requires
          age verification
          {sessionId ? " · order_id bound to session" : ""}
        </p>
        </>
      ) : null}

      {flags.fanvueExperiencesEnabled ? (
        <div className="space-y-2">
          <a
            href={creatorUrl}
            className="flex w-full items-center justify-between rounded-md border border-zinc-600 px-4 py-3 text-sm font-medium text-zinc-100 hover:border-zinc-400"
          >
            <span>{fanvue.label}</span>
            <span>${fanvue.priceUsd.toFixed(2)}</span>
          </a>
          <p className="text-xs text-zinc-500">
            Fanvue Experiences + OAuth Creator Payments. Purchase bridge uses
            clientReferenceId=session_id; entitlements grant only on signed
            webhooks (never from purchaseResult UI).
          </p>
        </div>
      ) : null}
    </div>
  );
}
