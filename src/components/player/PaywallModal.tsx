"use client";

import { CheckoutCta } from "@/components/checkout/CheckoutCta";
import { TwoFansCheckout } from "@/components/checkout/TwoFansCheckout";
import { AgeClickwrap } from "@/components/compliance/AgeClickwrap";
import { Sheet } from "@/components/ui/Sheet";
import { siteConfig } from "@/config/siteConfig";
import type { AgeConfirmResult } from "@/lib/ageClient";

/** Dev-only shortcut; hidden in production builds unless explicitly enabled. */
const SHOW_LOCAL_UNLOCK_STUB =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_ENABLE_LOCAL_UNLOCK_STUB === "1";

/** Gate steps: 403 clickwrap → 403 age verification → 402 payment. */
export type PaywallReason = "paywall" | "clickwrap" | "age_gate";

export type PaywallVariant = "episode" | "phone_tease";

type PaywallModalProps = {
  open: boolean;
  reason: PaywallReason;
  onClose: () => void;
  ageClickwrap: boolean;
  ageVerified?: boolean;
  onAgeClickwrap: () => Promise<AgeConfirmResult>;
  onUnlockStub: () => void;
  /** Fired after the server confirms a paid 2fans order for this session. */
  onTwoFansUnlocked?: (info: { turnsRemaining: number | null }) => void;
  sessionId?: string | null;
  /** Turn-3 Phone cliffhanger uses phone_tease copy. */
  variant?: PaywallVariant;
};

function Benefit({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-[14px] leading-snug text-[rgba(244,236,228,0.82)]">
      <svg
        className="mt-[3px] shrink-0 text-[#e8b87d]"
        width="14"
        height="14"
        viewBox="0 0 14 14"
        fill="none"
        aria-hidden
      >
        <path
          d="M2.5 7.4 5.7 10.4 11.6 3.8"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>{children}</span>
    </li>
  );
}

/**
 * Smoked-glass sheet over the stage: age steps, then the $7.99 "Behind the
 * Door" unlock. Stays open across 403 → 402.
 */
export function PaywallModal({
  open,
  reason,
  onClose,
  ageClickwrap,
  ageVerified = false,
  onAgeClickwrap,
  onUnlockStub,
  onTwoFansUnlocked,
  sessionId,
  variant = "episode",
}: PaywallModalProps) {
  const showClickwrap =
    reason === "clickwrap" || reason === "age_gate" || !ageClickwrap;
  const isTease = variant === "phone_tease" && reason === "paywall";
  const isPaywall = reason === "paywall" && ageClickwrap;
  const turns = siteConfig.roleplay.paidUnlockTurns;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      label={
        isPaywall ? "Unlock Room 412" : reason === "clickwrap" ? "Confirm your age" : "Age verification"
      }
      z={70}
      maxWidth={440}
      scrim="light"
    >
      <div className="relative overflow-y-auto px-6 pb-7 pt-2" data-testid="paywall-sheet">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-48"
          style={{
            background:
              "radial-gradient(ellipse 70% 100% at 50% 0%, rgba(217,56,90,0.2), transparent 70%)",
          }}
        />
        <div className="relative space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="hush-eyebrow">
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
                className="hush-display mt-2 text-[2rem] italic leading-[1.05]"
              >
                {reason === "clickwrap"
                  ? "Confirm your age"
                  : reason === "age_gate"
                    ? "Age verification required"
                    : isTease
                      ? "Elena locked her phone"
                      : "Step Inside Room 412 — Elena is waiting"}
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[rgba(244,236,228,0.62)]">
                {reason === "clickwrap"
                  ? `Explicit scenes require ${siteConfig.compliance.viewerMinimumAge}+ confirmation.`
                  : reason === "age_gate"
                    ? "Confirm you are 18 or older to continue. This jurisdiction requires it before explicit scenes."
                    : isTease
                      ? "Your three free whispers are spent. Step inside to keep texting — and hear what she almost said."
                      : "The door is open a crack. One tap and you’re behind it."}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="-mr-2 shrink-0 rounded-full px-3 py-1.5 text-xs uppercase tracking-[0.14em] text-[rgba(244,236,228,0.5)] transition hover:text-[#f6dcb4]"
              aria-label="Close"
            >
              Close
            </button>
          </div>

          {showClickwrap ? (
            <AgeClickwrap
              attested={ageClickwrap && reason === "paywall"}
              onAttest={onAgeClickwrap}
            />
          ) : null}

          {isPaywall ? (
            <div className="space-y-5">
              <ul className="space-y-2.5">
                <Benefit>Instant unlock — the rest of Episode 1, uncut, the moment payment clears</Benefit>
                <Benefit>Room 412 Phone: {turns} messages with Elena, voice notes included</Benefit>
                <Benefit>One-time ${siteConfig.payments.twofans.priceUsd.toFixed(2)}. No account. No subscription.</Benefit>
              </ul>
              {ageVerified ? (
                <p className="sr-only">Age verified.</p>
              ) : null}
              <TwoFansCheckout
                sessionId={sessionId}
                onUnlocked={(info) => onTwoFansUnlocked?.(info)}
              />
              <CheckoutCta sessionId={sessionId} />
              {SHOW_LOCAL_UNLOCK_STUB ? (
                <button
                  type="button"
                  onClick={onUnlockStub}
                  className="w-full rounded-full border border-dashed border-white/15 px-4 py-2 text-xs text-white/40 hover:text-white/80"
                >
                  {isTease ? "Unlock Room 412 (local)" : "Grant entitlement (local)"}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}
