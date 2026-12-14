"use client";

import { useState } from "react";
import { LegalDrawer } from "./LegalDrawer";
import {
  COMPLIANCE_BAR_TEXT,
  LEGAL_DRAWERS,
  type LegalDrawerId,
} from "@/config/legalCopy";

type ComplianceBarProps = {
  /** "page" sits in normal flow; "overlay" is embedded at the foot of a drawer. */
  variant?: "page" | "overlay";
};

/** Compact 18+ / AI / 2257 / billing bar with bottom-sheet drawers. */
export function ComplianceBar({ variant = "page" }: ComplianceBarProps) {
  const [openId, setOpenId] = useState<LegalDrawerId | null>(null);

  return (
    <>
      <div
        data-compliance-bar={variant}
        className={`px-3 py-2 text-center text-[10.5px] leading-snug text-[rgba(244,236,228,0.5)] ${
          variant === "overlay"
            ? "shrink-0 border-t border-[rgba(232,184,125,0.14)] bg-[rgba(6,4,8,0.9)]"
            : ""
        }`}
      >
        <p>{COMPLIANCE_BAR_TEXT}</p>
        <nav
          aria-label="Legal"
          className="mt-1.5 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1"
        >
          {LEGAL_DRAWERS.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setOpenId(d.id)}
              className="text-[rgba(232,184,125,0.85)] underline decoration-[rgba(232,184,125,0.25)] underline-offset-2 transition hover:text-[#f6dcb4]"
            >
              {d.label}
            </button>
          ))}
        </nav>
      </div>
      <LegalDrawer drawerId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
