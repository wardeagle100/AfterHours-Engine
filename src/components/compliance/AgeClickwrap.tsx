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
      <p className="text-sm text-emerald-400/90">
        Age confirmed ({siteConfig.compliance.viewerMinimumAge}+).
      </p>
    );
  }

  return (
    <div className="rounded-lg border border-zinc-700 bg-zinc-900/80 p-4">
      <p className="mb-3 text-sm text-zinc-300">
        You must confirm you are {siteConfig.compliance.viewerMinimumAge} years
        of age or older before viewing explicit scenes.
      </p>
      <button
        type="button"
        onClick={onAttest}
        className="rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-white"
      >
        I am {siteConfig.compliance.viewerMinimumAge}+ — continue
      </button>
    </div>
  );
}
