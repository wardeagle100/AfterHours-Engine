import type { ViewerSessionRecord } from "./viewerSessionStore";

export const AGE_PROVIDER_CLICKWRAP = "clickwrap";

/** Providers that are self-attestation only (no third-party IDV). */
const SELF_ATTESTED_PROVIDERS = new Set(["clickwrap", "manual_stub"]);

/**
 * When true, the 18+ clickwrap does NOT satisfy regulated-jurisdiction sessions;
 * only a third-party provider (e.g. Fanvue) may mark them verified.
 */
export function requireThirdPartyIdv(): boolean {
  return process.env.REQUIRE_THIRD_PARTY_IDV === "true";
}

export function isSelfAttestedProvider(provider: string | null | undefined): boolean {
  return Boolean(provider && SELF_ATTESTED_PROVIDERS.has(provider));
}

/** True when age verification stands for this session under the current IDV policy. */
export function effectiveAgeVerified(
  session: Pick<ViewerSessionRecord, "ageVerified" | "regulated" | "flags">,
): boolean {
  if (!session.ageVerified) return false;
  if (
    requireThirdPartyIdv() &&
    session.regulated &&
    isSelfAttestedProvider(session.flags?.age_verification_provider)
  ) {
    return false;
  }
  return true;
}
