"use client";

import { useState } from "react";
import { siteConfig } from "@/config/siteConfig";
import type { AgeConfirmResult } from "@/lib/ageClient";

type AgeClickwrapProps = {
  attested: boolean;
  /** Resolves after the server has recorded (or rejected) the confirmation. */
  onAttest: () => Promise<AgeConfirmResult>;
};

/**
 * 18+ clickwrap required before any explicit SceneNode. Awaits the server,
 * shows a spinner while pending and an inline message on failure.
 */
export function AgeClickwrap({ attested, onAttest }: AgeClickwrapProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (attested) {
    return (
      <p className="text-sm text-[rgba(232,184,125,0.9)]">
        Age confirmed ({siteConfig.compliance.viewerMinimumAge}+).
      </p>
    );
  }

  async function handleClick() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onAttest();
      if (!result.ok) setError(result.error);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[rgba(232,184,125,0.16)] bg-[rgba(6,3,8,0.5)] p-4">
      <p className="mb-3 text-sm leading-relaxed text-[rgba(244,236,228,0.72)]">
        You must confirm you are {siteConfig.compliance.viewerMinimumAge} years
        of age or older before viewing explicit scenes.
      </p>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={busy}
        aria-busy={busy}
        data-testid="age-confirm"
        className="hush-btn hush-btn--primary hush-beam w-full disabled:cursor-wait"
      >
        {busy ? (
          <>
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
              aria-hidden
            />
            Confirming…
          </>
        ) : (
          <>I am {siteConfig.compliance.viewerMinimumAge}+ — continue</>
        )}
      </button>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-[#ff8fa5]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
