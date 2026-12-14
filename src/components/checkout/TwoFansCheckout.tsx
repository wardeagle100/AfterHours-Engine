"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PaymentBadges } from "@/components/ui/PaymentBadges";
import { siteConfig } from "@/config/siteConfig";
import { sessionIdToExternalRef } from "@/lib/twofansRef";

const POLL_INTERVAL_MS = 5000;
const POLL_MAX_ATTEMPTS = 36;
const PENDING_KEY = "ah_2fans_pending";

type VerifyResponse = {
  ok: boolean;
  unlocked?: boolean;
  state?: "pending" | "refunded";
  error?: string;
  turnsRemaining?: number | null;
};

type TwoFansCheckoutProps = {
  sessionId?: string | null;
  /** Called once the server confirms a paid, non-refunded order. */
  onUnlocked: (info: { turnsRemaining: number | null }) => void;
};

type Phase = "idle" | "waiting" | "checking" | "pending" | "refunded" | "error";

/**
 * 2fans guest card checkout: opens 2fans in a new tab, then polls our verify
 * endpoint (on return, on tab focus, on an interval, and on button press).
 * The browser never decides entitlement: only POST /api/checkout/2fans/verify
 * (order lookup with the server-held API key) or the signed webhook unlocks.
 */
export function TwoFansCheckout({ sessionId, onUnlocked }: TwoFansCheckoutProps) {
  const { twofans } = siteConfig.payments;
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attempts = useRef(0);
  const inFlight = useRef(false);
  const done = useRef(false);
  const onUnlockedRef = useRef(onUnlocked);

  useEffect(() => {
    onUnlockedRef.current = onUnlocked;
  }, [onUnlocked]);

  const validSession = Boolean(sessionId && sessionIdToExternalRef(sessionId));

  const stopPolling = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const verifyOnce = useCallback(
    async (manual: boolean): Promise<boolean> => {
      if (!sessionId || inFlight.current || done.current) return false;
      inFlight.current = true;
      setPhase("checking");
      try {
        const res = await fetch("/api/checkout/2fans/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
        const data = (await res.json().catch(() => ({}))) as VerifyResponse;
        if (data.ok && data.unlocked) {
          done.current = true;
          stopPolling();
          try {
            sessionStorage.removeItem(PENDING_KEY);
          } catch {
            /* storage unavailable */
          }
          setPhase("idle");
          setMessage("Unlocked. Welcome in.");
          onUnlockedRef.current({ turnsRemaining: data.turnsRemaining ?? null });
          return true;
        }
        if (res.status === 429) {
          setPhase("waiting");
          return false;
        }
        if (data.ok && data.state === "refunded") {
          setPhase("refunded");
          setMessage("That payment was refunded, so access was not unlocked.");
          return false;
        }
        if (!res.ok) {
          setPhase(manual ? "error" : "waiting");
          if (manual) {
            setMessage(
              "We couldn't reach the payment check just now. Try again in a moment.",
            );
          }
          return false;
        }
        setPhase(manual ? "pending" : "waiting");
        if (manual) {
          setMessage(
            "No payment found yet. If you just paid, give it a few seconds and press again.",
          );
        }
        return false;
      } catch {
        setPhase(manual ? "error" : "waiting");
        return false;
      } finally {
        inFlight.current = false;
      }
    },
    [sessionId, stopPolling],
  );

  const startPolling = useCallback(() => {
    stopPolling();
    attempts.current = 0;
    const tick = async () => {
      if (done.current) return;
      attempts.current += 1;
      const ok = await verifyOnce(false);
      if (ok || done.current) return;
      if (attempts.current >= POLL_MAX_ATTEMPTS) {
        setPhase("pending");
        setMessage(
          "Still waiting on your payment. Press “I’ve Paid” once the 2fans page confirms it.",
        );
        return;
      }
      timer.current = setTimeout(tick, POLL_INTERVAL_MS);
    };
    void tick();
  }, [stopPolling, verifyOnce]);

  // Returning from 2fans (tab refocus, or a reload while payment is pending).
  useEffect(() => {
    if (!validSession) return;
    let pending = false;
    try {
      pending = sessionStorage.getItem(PENDING_KEY) === sessionId;
    } catch {
      /* storage unavailable */
    }
    if (pending) startPolling();

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      let flagged = false;
      try {
        flagged = sessionStorage.getItem(PENDING_KEY) === sessionId;
      } catch {
        flagged = false;
      }
      if (flagged && !done.current) startPolling();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      stopPolling();
    };
  }, [validSession, sessionId, startPolling, stopPolling]);

  function onPayClick() {
    try {
      if (sessionId) sessionStorage.setItem(PENDING_KEY, sessionId);
    } catch {
      /* storage unavailable */
    }
    done.current = false;
    setPhase("waiting");
    setMessage("Finish paying in the new tab. We'll unlock Room 412 as soon as it clears.");
    startPolling();
  }

  if (!validSession) {
    return (
      <p className="text-sm text-[rgba(244,236,228,0.55)]">
        Start a session first to unlock Room 412.
      </p>
    );
  }

  const href = `/api/checkout/2fans?sessionId=${encodeURIComponent(sessionId!)}`;
  const busy = phase === "checking";

  return (
    <div className="space-y-3" data-testid="twofans-checkout">
      <a
        href={href}
        target="_blank"
        rel="noopener"
        onClick={onPayClick}
        className="hush-btn hush-btn--primary hush-beam w-full py-4 text-[0.95rem]"
      >
        Unlock {twofans.label.replace(/^Unlock\s+/i, "")} — ${twofans.priceUsd.toFixed(2)}
      </a>
      <PaymentBadges />
      <button
        type="button"
        onClick={() => void verifyOnce(true)}
        disabled={busy}
        className="mx-auto block rounded-full px-4 py-2 text-[13px] text-[rgba(246,220,180,0.78)] underline decoration-[rgba(232,184,125,0.3)] underline-offset-4 transition hover:text-[#f6dcb4] disabled:opacity-50"
      >
        {busy ? "Checking payment…" : "I’ve Paid — Unlock Now"}
      </button>
      <p className="text-center text-[11px] leading-snug text-[rgba(244,236,228,0.42)]">
        One-time ${twofans.priceUsd.toFixed(2)} guest checkout on 2fans. No
        account, no subscription. Charges may appear as{" "}
        {twofans.cardDescriptors.join(" or ")}.
      </p>
      {message ? (
        <p
          role="status"
          className={`text-center text-xs ${phase === "error" || phase === "refunded" ? "text-[#ff8fa5]" : "text-[rgba(232,184,125,0.9)]"}`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
