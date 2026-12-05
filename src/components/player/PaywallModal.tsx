"use client";

import { CheckoutCta } from "@/components/checkout/CheckoutCta";
import { AgeClickwrap } from "@/components/compliance/AgeClickwrap";
import { siteConfig } from "@/config/siteConfig";

/** Gate steps: 403 clickwrap → 403 age verification → 402 payment. */
export type PaywallReason = "paywall" | "clickwrap" | "age_gate";

export type PaywallVariant = "episode" | "phone_tease";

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
  /** Turn-3 Phone cliffhanger uses phone_tease copy. */
  variant?: PaywallVariant;
};

/**
 * Blurred-glass paywall — stays open across 403 → 402.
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
  variant = "episode",
}: PaywallModalProps) {
  if (!open) return null;

  const showClickwrap = reason === "clickwrap" || !ageClickwrap;
  const isTease = variant === "phone_tease" && reason === "paywall";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-md sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paywall-title"
    >
      <div className="ah-glass ah-fade-up w-full max-w-[400px] space-y-4 rounded-3xl p-5 shadow-[0_30px_80px_rgba(0,0,0,0.55)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[rgba(212,160,90,0.75)]">
              {reason === "clickwrap"
                ? "Step 1 · Age"
                : reason === "age_gate"
                  ? "Step 2 · Verification"
                  : isTease
                    ? "Room 412 · Locked"
                    : "Step 3 · Unlock"}
            </p>
            <h2
              id="paywall-title"
              className="mt-1 font-[family-name:var(--font-display)] text-2xl text-[#f7f2ea]"
            >
              {reason === "clickwrap"
                ? "Confirm your age"
                : reason === "age_gate"
                  ? "Age verification required"
                  : isTease
                    ? "Elena locked her phone"
                    : "Unlock the rest of Episode 1"}
            </h2>
            <p className="mt-1 text-sm text-[rgba(244,240,234,0.5)]">
              {reason === "clickwrap"
                ? `Explicit scenes require ${siteConfig.compliance.viewerMinimumAge}+ confirmation.`
                : reason === "age_gate"
                  ? "This jurisdiction requires age verification before explicit unlock."
                  : isTease
                    ? "Your three free whispers are spent. Unlock Room 412 access to keep texting — and hear what she almost said."
                    : "Continue past the R-rated intro with crypto (default) or Fanvue Experiences."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-white/40 hover:text-white/80"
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
            className="w-full rounded-2xl border border-[rgba(212,160,90,0.45)] bg-[rgba(212,160,90,0.1)] px-4 py-3 text-sm text-[#f4e4c4] hover:border-[rgba(212,160,90,0.7)]"
          >
            I’ve verified my age
          </button>
        ) : null}

        {reason === "paywall" && ageClickwrap ? (
          <div className="space-y-3">
            {ageVerified ? (
              <p className="text-xs text-emerald-300/90">Age verified.</p>
            ) : null}
            <CheckoutCta sessionId={sessionId} />
            <button
              type="button"
              onClick={onUnlockStub}
              className="w-full rounded-2xl bg-gradient-to-r from-[#8f2e2e] to-[#c43c3c] px-4 py-3 text-sm font-medium text-white shadow-[0_12px_36px_rgba(196,60,60,0.3)] hover:brightness-110"
            >
              {isTease ? "Unlock Room 412 (local)" : "Grant entitlement (local)"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
