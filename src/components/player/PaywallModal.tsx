"use client";

import { CheckoutCta } from "@/components/checkout/CheckoutCta";
import { AgeClickwrap } from "@/components/compliance/AgeClickwrap";
import { siteConfig } from "@/config/siteConfig";

/** Gate steps: 403 clickwrap → 403 age verification → 402 payment. */
export type PaywallReason = "paywall" | "clickwrap" | "age_gate";

type PaywallModalProps = {
  open: boolean;
  reason: PaywallReason;
  onClose: () => void;
  ageClickwrap: boolean;
  ageVerified?: boolean;
  onAgeClickwrap: () => void;
  onUnlockStub: () => void;
  onAgeVerifiedStub?: () => void;
  sessionId?: string | null;
};

/**
 * Blocks explicit nodes until clickwrap (+ AV if regulated) then payment.
 * Stays open across 403 → 402 so the flow feels continuous.
 */
export function PaywallModal({
  open,
  reason,
  onClose,
  ageClickwrap,
  ageVerified = false,
  onAgeClickwrap,
  onUnlockStub,
  onAgeVerifiedStub,
  sessionId,
}: PaywallModalProps) {
  if (!open) return null;

  const showClickwrap = reason === "clickwrap" || !ageClickwrap;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paywall-title"
    >
      <div className="w-full max-w-md space-y-4 rounded-xl border border-zinc-700 bg-zinc-950 p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">
              {reason === "clickwrap"
                ? "Step 1 · Clickwrap"
                : reason === "age_gate"
                  ? "Step 2 · Age verification"
                  : "Step 3 · Payment"}
            </p>
            <h2
              id="paywall-title"
              className="text-lg font-semibold text-zinc-50"
            >
              {reason === "clickwrap"
                ? "Confirm your age"
                : reason === "age_gate"
                  ? "Age verification required"
                  : "Unlock the rest of Episode 1"}
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              {reason === "clickwrap"
                ? `Explicit scenes require ${siteConfig.compliance.viewerMinimumAge}+ confirmation.`
                : reason === "age_gate"
                  ? "This jurisdiction requires age verification before explicit unlock."
                  : "Continue past the R-rated intro with crypto (default) or Fanvue Experiences."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-zinc-500 hover:text-zinc-300"
            aria-label="Close"
          >
            Close
          </button>
        </div>

        {showClickwrap ? (
          <AgeClickwrap attested={ageClickwrap} onAttest={onAgeClickwrap} />
        ) : null}

        {reason === "age_gate" ? (
          <button
            type="button"
            onClick={onAgeVerifiedStub}
            className="w-full rounded-md border border-amber-600/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-100 hover:border-amber-500"
          >
            Mark age_verified (scaffold)
          </button>
        ) : null}

        {reason === "paywall" && ageClickwrap ? (
          <div className="space-y-3">
            {ageVerified ? (
              <p className="text-xs text-emerald-400/90">Age verified.</p>
            ) : null}
            <CheckoutCta sessionId={sessionId} />
            <button
              type="button"
              onClick={onUnlockStub}
              className="w-full rounded-md bg-emerald-500/90 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-emerald-400"
            >
              Grant entitlement (local scaffold)
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
