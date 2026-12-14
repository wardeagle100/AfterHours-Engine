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
  const { nowpayments, fanvue } = siteConfig.pricing.episode1;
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

  if (!flags.nowpaymentsEnabled && !flags.fanvueExperiencesEnabled) return null;

  return (
    <div className="space-y-2 border-t border-[rgba(232,184,125,0.12)] pt-3 text-center">
      {flags.nowpaymentsEnabled ? (
        <a
          href={nowUrl}
          className="block text-[12.5px] text-[rgba(246,220,180,0.7)] underline decoration-[rgba(232,184,125,0.25)] underline-offset-4 hover:text-[#f6dcb4]"
          data-order-id={
            sessionId ? buildEp1NowPaymentsOrderId(sessionId) : undefined
          }
        >
          {nowpayments.label} · ${nowpayments.priceUsd.toFixed(2)}
        </a>
      ) : null}

      {flags.fanvueExperiencesEnabled ? (
        <a
          href={creatorUrl}
          className="block text-[12.5px] text-[rgba(246,220,180,0.7)] underline decoration-[rgba(232,184,125,0.25)] underline-offset-4 hover:text-[#f6dcb4]"
        >
          Prefer Fanvue? {fanvue.label} · ${fanvue.priceUsd.toFixed(2)}
        </a>
      ) : null}
    </div>
  );
}
