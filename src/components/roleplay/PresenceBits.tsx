"use client";

import { receiptLabel, type ReceiptState } from "@/lib/phonePresence";

/** "Elena is typing…" bubble: three pulsing champagne dots (static under reduced motion). */
export function TypingIndicator() {
  return (
    <div
      className="mr-8 inline-flex w-fit items-center gap-2.5 rounded-2xl border border-[rgba(232,184,125,0.1)] bg-[rgba(255,255,255,0.045)] px-3.5 py-2.5"
      role="status"
      aria-live="polite"
      data-testid="typing-indicator"
    >
      <span className="inline-flex items-center gap-1" aria-hidden>
        <span className="hush-typing-dot" />
        <span className="hush-typing-dot" />
        <span className="hush-typing-dot" />
      </span>
      <span className="text-[11px] tracking-wide text-[rgba(244,236,228,0.5)]">
        Elena is typing…
      </span>
    </div>
  );
}

function Tick({ double }: { double: boolean }) {
  return (
    <svg
      width={double ? 15 : 11}
      height="10"
      viewBox={double ? "0 0 15 10" : "0 0 11 10"}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M1 5.5 4 8.5 10 1.5" />
      {double ? <path d="M5.5 8.5 14 1.5" opacity="0.9" /> : null}
    </svg>
  );
}

/** Delivered → Read receipt under the viewer's latest message. */
export function Receipt({ state }: { state: ReceiptState }) {
  return (
    <p
      className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] uppercase tracking-[0.14em] transition-colors duration-500 ${
        state === "read"
          ? "text-[#e8b87d]"
          : "text-[rgba(244,236,228,0.38)]"
      }`}
      data-testid="receipt"
      data-state={state}
    >
      {state === "sent" ? null : <Tick double={state === "read"} />}
      {receiptLabel(state)}
    </p>
  );
}
