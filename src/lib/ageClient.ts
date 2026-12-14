export type AgeConfirmResult =
  | { ok: true; ageVerified: boolean }
  | { ok: false; error: string; requiresThirdParty?: boolean };

/**
 * Records the 18+ clickwrap server-side. Always resolves (never throws) so
 * callers can render the error inline instead of swallowing it.
 */
export async function confirmAge(sessionId: string): Promise<AgeConfirmResult> {
  try {
    const res = await fetch("/api/playback/age-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, attested: true }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      ageVerified?: boolean;
      requiresThirdParty?: boolean;
      message?: string;
      error?: string;
    };
    if (res.ok && data.ok) {
      if (data.requiresThirdParty) {
        return {
          ok: false,
          requiresThirdParty: true,
          error:
            data.message ??
            "Your jurisdiction requires third-party age verification.",
        };
      }
      return { ok: true, ageVerified: Boolean(data.ageVerified) };
    }
    return { ok: false, error: ageErrorCopy(data.error, res.status) };
  } catch {
    return {
      ok: false,
      error: "Couldn’t reach the server. Check your connection and try again.",
    };
  }
}

function ageErrorCopy(code: string | undefined, status: number): string {
  if (status === 404 || code === "session_not_found") {
    return "Your session expired. Refresh the page and try again.";
  }
  if (status >= 500 || code === "persist_failed") {
    return "We couldn’t save your confirmation. Please try again.";
  }
  return "Couldn’t confirm your age. Please try again.";
}
