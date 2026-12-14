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

/** Compact dark 18+ / AI / 2257 / billing bar with modal drawers. */
export function ComplianceBar({ variant = "page" }: ComplianceBarProps) {
  const [openId, setOpenId] = useState<LegalDrawerId | null>(null);

  return (
    <>
      <div
        data-compliance-bar={variant}
        className={`border-t border-white/10 bg-[#080605] px-3 py-2 text-center text-[10px] leading-snug text-white/55 ${
          variant === "overlay" ? "shrink-0" : ""
        }`}
      >
        <p>{COMPLIANCE_BAR_TEXT}</p>
        <nav
          aria-label="Legal"
          className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5"
        >
          {LEGAL_DRAWERS.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setOpenId(d.id)}
              className="text-[rgba(212,160,90,0.85)] underline decoration-white/20 underline-offset-2 hover:text-[#f4e4c4]"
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
