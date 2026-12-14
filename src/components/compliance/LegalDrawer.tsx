"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { getLegalDrawer, type LegalDrawerId } from "@/config/legalCopy";

type LegalDrawerProps = {
  drawerId: LegalDrawerId | null;
  onClose: () => void;
};

/** Bottom-sheet modal for the compliance bar; stacks above paywalls and drawers. */
export function LegalDrawer({ drawerId, onClose }: LegalDrawerProps) {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!drawerId) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerId, onClose]);

  if (!drawerId || typeof document === "undefined") return null;
  const content = getLegalDrawer(drawerId);

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-drawer-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-[460px] flex-col rounded-2xl border border-white/10 bg-[#0d0b0a] shadow-[0_30px_80px_rgba(0,0,0,0.6)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <h2
            id="legal-drawer-title"
            className="font-[family-name:var(--font-display)] text-xl text-[#f7f2ea]"
          >
            {content.title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-white/50 hover:text-white/90"
            aria-label="Close"
          >
            Close
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-5 py-4 text-[13px] leading-relaxed text-white/70">
          {content.sections.map((section) => (
            <section key={section.heading} className="space-y-1.5">
              <h3 className="text-[11px] font-medium uppercase tracking-[0.16em] text-[rgba(212,160,90,0.8)]">
                {section.heading}
              </h3>
              {section.body.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
