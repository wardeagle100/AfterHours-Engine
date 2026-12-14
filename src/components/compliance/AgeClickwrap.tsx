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
      <p className="text-sm text-emerald-300/90">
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
    <div className="rounded-2xl border border-white/10 bg-black/35 p-4">
      <p className="mb-3 text-sm text-[rgba(244,240,234,0.7)]">
        You must confirm you are {siteConfig.compliance.viewerMinimumAge} years
        of age or older before viewing explicit scenes.
      </p>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={busy}
        aria-busy={busy}
        data-testid="age-confirm"
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f4f0ea] px-4 py-2.5 text-sm font-medium text-[#121014] hover:bg-white disabled:cursor-wait disabled:opacity-80"
      >
        {busy ? (
          <>
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-[#121014]/25 border-t-[#121014]"
              aria-hidden
            />
            Confirming…
          </>
        ) : (
          <>I am {siteConfig.compliance.viewerMinimumAge}+ — continue</>
        )}
      </button>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-rose-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}
