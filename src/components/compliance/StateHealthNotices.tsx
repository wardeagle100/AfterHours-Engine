import { isTxHealthWarningsEnabled } from "@/config/compliance";

/** 14pt ≈ 18.67px; use 19px to meet statutory minimum conspicuously. */
const NOTICE_FONT_PX = 19;

const AL_WARNINGS = [
  "ALABAMA HEALTH AND HUMAN SERVICES WARNING: Pornography is potentially biologically addictive, is proven to harm human brain development, desensitizes brain reward circuits, increases conditioned responses, and weakens brain function.",
  "ALABAMA HEALTH AND HUMAN SERVICES WARNING: Exposure to this content is associated with low self-esteem and body image, eating disorders, impaired brain development, and other emotional and mental illnesses.",
  "ALABAMA HEALTH AND HUMAN SERVICES WARNING: Pornography increases the demand for prostitution, child exploitation, and child pornography.",
] as const;

const TX_WARNINGS = [
  "TEXAS HEALTH AND HUMAN SERVICES WARNING: Pornography is potentially biologically addictive, is proven to harm human brain development, desensitizes brain reward circuits, increases conditioned responses, and weakens brain function.",
  "TEXAS HEALTH AND HUMAN SERVICES WARNING: Exposure to this content is associated with low self-esteem and body image, eating disorders, impaired brain development, and other emotional and mental illnesses.",
  "TEXAS HEALTH AND HUMAN SERVICES WARNING: Pornography increases the demand for prostitution, child exploitation, and child pornography.",
] as const;

const SAMHSA_FOOTER = [
  "U.S. SUBSTANCE ABUSE AND MENTAL HEALTH SERVICES ADMINISTRATION HELPLINE:",
  "1-800-662-HELP (4357)",
  "THIS HELPLINE IS A FREE, CONFIDENTIAL INFORMATION SERVICE (IN ENGLISH OR SPANISH) OPEN 24 HOURS PER DAY, FOR INDIVIDUALS AND FAMILY MEMBERS FACING MENTAL HEALTH OR SUBSTANCE USE DISORDERS. THE SERVICE PROVIDES REFERRAL TO LOCAL TREATMENT FACILITIES, SUPPORT GROUPS, AND COMMUNITY-BASED ORGANIZATIONS.",
] as const;

function normalizeState(region?: string | null): string {
  return (region ?? "").toUpperCase().replace(/^US-/, "");
}

export type StateHealthNoticesProps = {
  /** ISO region / state code, e.g. AL or TX (from middleware geo). */
  region?: string | null;
  /** When true, show landing-page health warnings for the matched state. */
  isLandingPage?: boolean;
  /** Force SAMHSA block (AL HB164 every-page requirement). */
  showSamhsa?: boolean;
};

/**
 * AL HB164: three health warnings on landing (19px) + SAMHSA on every page.
 * TX HB1181-style warnings: gated by NEXT_PUBLIC_ENABLE_TX_HEALTH_WARNINGS
 * (default false).
 */
export function StateHealthNotices({
  region,
  isLandingPage = false,
  showSamhsa,
}: StateHealthNoticesProps) {
  const state = normalizeState(region);
  const showAlLanding = isLandingPage && state === "AL";
  const showTxLanding =
    isLandingPage && state === "TX" && isTxHealthWarningsEnabled();
  const includeSamhsa =
    showSamhsa === true ||
    state === "AL" ||
    (state === "TX" && isTxHealthWarningsEnabled());

  const style = { fontSize: `${NOTICE_FONT_PX}px` } as const;

  if (!showAlLanding && !showTxLanding && !includeSamhsa) {
    return null;
  }

  return (
    <div className="space-y-4 text-zinc-400" style={style}>
      {showAlLanding
        ? AL_WARNINGS.map((text) => (
            <p key={text} className="leading-snug">
              {text}
            </p>
          ))
        : null}

      {showTxLanding
        ? TX_WARNINGS.map((text) => (
            <p key={text} className="leading-snug">
              {text}
            </p>
          ))
        : null}

      {includeSamhsa ? (
        <div className="space-y-1 border-t border-zinc-800 pt-4">
          {SAMHSA_FOOTER.map((line) => (
            <p key={line} className="leading-snug">
              {line}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** SAMHSA-only block for site-wide footer (AL HB164 every-page requirement). */
export function SamhsaHelplineNotice() {
  return (
    <div
      className="space-y-1 text-zinc-500"
      style={{ fontSize: `${NOTICE_FONT_PX}px` }}
    >
      {SAMHSA_FOOTER.map((line) => (
        <p key={line} className="leading-snug">
          {line}
        </p>
      ))}
    </div>
  );
}

export { AL_WARNINGS, TX_WARNINGS, SAMHSA_FOOTER, NOTICE_FONT_PX };
