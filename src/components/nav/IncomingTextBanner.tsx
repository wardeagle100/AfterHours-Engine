"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";
import { HANDOFF_BANNER_VISIBLE_MS } from "@/lib/phonePresence";

export type IncomingText = {
  id: string;
  from: string;
  preview: string;
};

type Props = {
  message: IncomingText | null;
  onOpen: () => void;
  onDismiss: () => void;
};

/**
 * iOS-style incoming-text banner in the Velvet Noir glass: slides in from the
 * top, auto-dismisses (paused while hovered/focused), and opens Room 412 Phone
 * on tap.
 */
export function IncomingTextBanner({ message, onOpen, onDismiss }: Props) {
  const reduce = useReducedMotion();
  const hold = useRef(false);

  useEffect(() => {
    if (!message) return;
    let remaining = HANDOFF_BANNER_VISIBLE_MS;
    let last = Date.now();
    const tick = window.setInterval(() => {
      const now = Date.now();
      if (!hold.current) remaining -= now - last;
      last = now;
      if (remaining <= 0) onDismiss();
    }, 250);
    return () => window.clearInterval(tick);
  }, [message, onDismiss]);

  return (
    <AnimatePresence>
      {message ? (
        <motion.div
          key={message.id}
          className="pointer-events-none fixed inset-x-0 top-0 z-[75] flex justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
          initial={reduce ? { opacity: 0 } : { y: -90, opacity: 0 }}
          animate={reduce ? { opacity: 1 } : { y: 0, opacity: 1 }}
          exit={reduce ? { opacity: 0 } : { y: -90, opacity: 0 }}
          transition={
            reduce
              ? { duration: 0.01 }
              : { type: "spring", damping: 26, stiffness: 320, mass: 0.8 }
          }
        >
          <div
            className="hush-glass pointer-events-auto relative w-full max-w-[420px] overflow-hidden rounded-[1.4rem] shadow-[0_18px_60px_rgba(0,0,0,0.55)]"
            onPointerEnter={() => (hold.current = true)}
            onPointerLeave={() => (hold.current = false)}
            onFocus={() => (hold.current = true)}
            onBlur={() => (hold.current = false)}
            role="status"
            aria-live="polite"
            data-testid="incoming-banner"
          >
            <button
              type="button"
              onClick={onOpen}
              className="flex w-full items-start gap-3 px-4 py-3.5 pr-12 text-left transition active:scale-[0.99]"
              aria-label={`New text from ${message.from}. Open Room 412 Phone.`}
              data-testid="incoming-banner-open"
            >
              <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[rgba(232,184,125,0.35)] bg-[rgba(217,56,90,0.18)] font-[family-name:var(--font-display)] text-lg italic text-[#f6dcb4]">
                E
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="hush-eyebrow !text-[10px]">
                    Room 412 · {message.from}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-[rgba(244,236,228,0.4)]">
                    now
                  </span>
                </span>
                <span className="mt-1 block text-[13.5px] leading-snug text-[#f6ecdf]">
                  {message.preview}
                </span>
                <span className="mt-1.5 block text-[10.5px] uppercase tracking-[0.16em] text-[#e8b87d]">
                  Tap to reply
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full text-[rgba(244,236,228,0.45)] transition hover:text-[#f6dcb4]"
              aria-label="Dismiss"
              data-testid="incoming-banner-dismiss"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                <path
                  d="M1 1l8 8M9 1 1 9"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
