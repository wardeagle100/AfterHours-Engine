"use client";

import { useRef } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { getLegalDrawer, type LegalDrawerId } from "@/config/legalCopy";

type LegalDrawerProps = {
  drawerId: LegalDrawerId | null;
  onClose: () => void;
};

/** Bottom-sheet legal drawer; stacks above paywalls and drawers. */
export function LegalDrawer({ drawerId, onClose }: LegalDrawerProps) {
  const current = drawerId ? getLegalDrawer(drawerId) : null;
  const lastRef = useRef(current);
  if (current) lastRef.current = current;
  const content = current ?? lastRef.current;

  return (
    <Sheet
      open={Boolean(current)}
      onClose={onClose}
      label={content?.title ?? "Legal"}
      z={90}
      maxWidth={520}
    >
      {content ? (
        <>
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[rgba(232,184,125,0.14)] px-6 pb-3 pt-1">
            <h2
              id="legal-drawer-title"
              className="font-[family-name:var(--font-display)] text-2xl italic text-[#f6ecdf]"
            >
              {content.title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-3 py-1.5 text-xs uppercase tracking-[0.14em] text-[rgba(244,236,228,0.55)] transition hover:text-[#f6dcb4]"
              aria-label="Close"
            >
              Close
            </button>
          </div>
          <div className="space-y-5 overflow-y-auto px-6 py-5 text-[13.5px] leading-relaxed text-[rgba(244,236,228,0.74)]">
            {content.sections.map((section) => (
              <section key={section.heading} className="space-y-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[rgba(232,184,125,0.85)]">
                  {section.heading}
                </h3>
                {section.body.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </section>
            ))}
          </div>
        </>
      ) : null}
    </Sheet>
  );
}
