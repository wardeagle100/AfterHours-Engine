"use client";

import { useState } from "react";
import { PaymentBadges } from "@/components/ui/PaymentBadges";
import { siteConfig } from "@/config/siteConfig";

type StripeCheckoutProps = {
  sessionId?: string | null;
  onUnlocked?: (info: { turnsRemaining: number | null }) => void;
};

/**
 * Mainstream Stripe recurring membership CTA ("Become More Than Friends" —
 * $12.99/mo). Creates a hosted Stripe Checkout Session with Apple Pay, Google
 * Pay, and major cards enabled, returning to `/?stripe_checkout=cs_...` for
 * automatic instant unlock.
 */
export function StripeCheckout({ sessionId, onUnlocked }: StripeCheckoutProps) {
  const { stripe } = siteConfig.payments;
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);

  if (!sessionId) {
    return (
      <p className="text-sm text-[rgba(244,236,228,0.55)]">
        Start a session first to unlock Room 412.
      </p>
    );
  }

  async function startCheckout() {
    if (!sessionId || busy) return;
    setBusy(true);
    setError(false);
    setMessage(null);
    try {
      const res = await fetch("/api/checkout/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        url?: string;
        checkoutSessionId?: string;
        error?: string;
      };
      if (data.ok && data.url) {
        try {
          if (data.checkoutSessionId) {
            sessionStorage.setItem("ah_stripe_cs", data.checkoutSessionId);
          }
        } catch {
          /* storage unavailable */
        }
        window.location.assign(data.url);
        return;
      }
      setError(true);
      setMessage(
        data.error === "stripe_not_configured"
          ? "Memberships are opening shortly. Check back in a moment."
          : "Couldn’t open Stripe Checkout right now. Please try again.",
      );
    } catch {
      setError(true);
      setMessage("Connection interrupted. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function checkUnlock() {
    if (!sessionId || checking) return;
    setChecking(true);
    setError(false);
    try {
      let csId: string | null = null;
      try {
        csId = sessionStorage.getItem("ah_stripe_cs");
      } catch {
        csId = null;
      }
      const res = await fetch("/api/checkout/stripe/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          ...(csId ? { checkoutSessionId: csId } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        unlocked?: boolean;
        turnsRemaining?: number | null;
      };
      if (data.ok && data.unlocked) {
        try {
          sessionStorage.removeItem("ah_stripe_cs");
        } catch {
          /* ignore */
        }
        setMessage("Room 412 Key active. Welcome inside.");
        onUnlocked?.({ turnsRemaining: data.turnsRemaining ?? null });
        return;
      }
      setMessage("No active membership found yet for this session.");
    } catch {
      setError(true);
      setMessage("Couldn’t verify membership just now. Try again in a moment.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="space-y-3" data-testid="stripe-checkout">
      <button
        type="button"
        onClick={() => void startCheckout()}
        disabled={busy}
        className="hush-btn hush-btn--primary hush-beam w-full py-4 text-[0.95rem]"
      >
        {busy
          ? "Opening Checkout…"
          : `${stripe.label} — $${stripe.priceUsd.toFixed(2)}/mo`}
      </button>
      <PaymentBadges />
      <button
        type="button"
        onClick={() => void checkUnlock()}
        disabled={checking}
        className="mx-auto block rounded-full px-4 py-1.5 text-[12.5px] text-[rgba(246,220,180,0.75)] underline decoration-[rgba(232,184,125,0.3)] underline-offset-4 transition hover:text-[#f6dcb4] disabled:opacity-50"
      >
        {checking ? "Checking membership…" : "Already subscribed? Refresh access"}
      </button>
      <p className="text-center text-[11px] leading-snug text-[rgba(244,236,228,0.45)]">
        ${stripe.priceUsd.toFixed(2)}/month via Stripe · Cancel anytime.
        Statement shows {stripe.cardDescriptors.join(" / ")}.
      </p>
      {message ? (
        <p
          role="status"
          className={`text-center text-xs ${
            error ? "text-[#ff8fa5]" : "text-[rgba(232,184,125,0.92)]"
          }`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
