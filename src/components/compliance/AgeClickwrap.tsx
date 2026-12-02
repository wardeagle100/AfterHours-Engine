"use client";

import { siteConfig } from "@/config/siteConfig";

type AgeClickwrapProps = {
  attested: boolean;
  onAttest: () => void;
};

/**
 * 18+ clickwrap required before any explicit SceneNode.
 */
export function AgeClickwrap({ attested, onAttest }: AgeClickwrapProps) {
  if (attested) {
    return (
      <p className="text-sm text-emerald-300/90">
        Age confirmed ({siteConfig.compliance.viewerMinimumAge}+).
      </p>
    );
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-black/35 p-4">
      <p className="mb-3 text-sm text-[rgba(244,240,234,0.7)]">
        You must confirm you are {siteConfig.compliance.viewerMinimumAge} years
        of age or older before viewing explicit scenes.
      </p>
      <button
        type="button"
        onClick={onAttest}
        className="w-full rounded-xl bg-[#f4f0ea] px-4 py-2.5 text-sm font-medium text-[#121014] hover:bg-white"
      >
        I am {siteConfig.compliance.viewerMinimumAge}+ — continue
      </button>
    </div>
  );
}
