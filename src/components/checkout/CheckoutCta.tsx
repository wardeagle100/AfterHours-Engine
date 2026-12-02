import { siteConfig, getCheckoutFlags } from "@/config/siteConfig";

/**
 * MVP day-1: NOWPayments is the default live checkout CTA.
 * Fanvue = Experiences + OAuth (Checkout Links removed).
 */
export function CheckoutCta() {
  const flags = getCheckoutFlags();
  const { nowpayments, fanvue, intro } = siteConfig.pricing.episode1;
  const nowUrl = process.env.NOWPAYMENTS_CHECKOUT_URL_EP1 ?? "#nowpayments";
  const creatorUrl = process.env.FANVUE_CREATOR_PROFILE_URL ?? "/api/auth/fanvue";

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-400">{intro.label}</p>

      <a
        href={nowUrl}
        className="flex w-full items-center justify-between rounded-md bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-900 hover:bg-white"
      >
        <span>{nowpayments.label}</span>
        <span>${nowpayments.priceUsd.toFixed(2)}</span>
      </a>
      <p className="text-xs text-zinc-500">
        Default live checkout · {nowpayments.currencies.join(" / ")} · requires
        age verification
      </p>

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
