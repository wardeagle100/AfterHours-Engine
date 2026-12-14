/** Statutory health / helpline copy (AL HB164, TX flag-gated, SAMHSA). Rendered conspicuously only for regulated geos; also summarized in the legal drawers. */

export const AL_WARNINGS = [
  "ALABAMA HEALTH AND HUMAN SERVICES WARNING: Pornography is potentially biologically addictive, is proven to harm human brain development, desensitizes brain reward circuits, increases conditioned responses, and weakens brain function.",
  "ALABAMA HEALTH AND HUMAN SERVICES WARNING: Exposure to this content is associated with low self-esteem and body image, eating disorders, impaired brain development, and other emotional and mental illnesses.",
  "ALABAMA HEALTH AND HUMAN SERVICES WARNING: Pornography increases the demand for prostitution, child exploitation, and child pornography.",
] as const;

export const TX_WARNINGS = [
  "TEXAS HEALTH AND HUMAN SERVICES WARNING: Pornography is potentially biologically addictive, is proven to harm human brain development, desensitizes brain reward circuits, increases conditioned responses, and weakens brain function.",
  "TEXAS HEALTH AND HUMAN SERVICES WARNING: Exposure to this content is associated with low self-esteem and body image, eating disorders, impaired brain development, and other emotional and mental illnesses.",
  "TEXAS HEALTH AND HUMAN SERVICES WARNING: Pornography increases the demand for prostitution, child exploitation, and child pornography.",
] as const;

export const SAMHSA_FOOTER = [
  "U.S. SUBSTANCE ABUSE AND MENTAL HEALTH SERVICES ADMINISTRATION HELPLINE:",
  "1-800-662-HELP (4357)",
  "THIS HELPLINE IS A FREE, CONFIDENTIAL INFORMATION SERVICE (IN ENGLISH OR SPANISH) OPEN 24 HOURS PER DAY, FOR INDIVIDUALS AND FAMILY MEMBERS FACING MENTAL HEALTH OR SUBSTANCE USE DISORDERS. THE SERVICE PROVIDES REFERRAL TO LOCAL TREATMENT FACILITIES, SUPPORT GROUPS, AND COMMUNITY-BASED ORGANIZATIONS.",
] as const;

/** Statutory warning body without the agency prefix, for the Terms drawer. */
export function stripWarningPrefix(text: string): string {
  return text.replace(/^[A-Z ]+WARNING:\s*/, "");
}

export const SAMHSA_PLAIN =
  "The U.S. Substance Abuse and Mental Health Services Administration (SAMHSA) National Helpline is a free, confidential information service, in English or Spanish, open 24 hours a day, for individuals and family members facing mental health or substance use disorders. It provides referrals to local treatment facilities, support groups, and community-based organizations: 1-800-662-HELP (4357).";
