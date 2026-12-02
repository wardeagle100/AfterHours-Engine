/**
 * Hard-locked compliance defaults for afterhours-engine.
 * Content bans, name filter, regulated jurisdictions, custodian keys.
 */

/** Characters must be clearly 25+. */
export const CHARACTER_MINIMUM_AGE = 25;

/** Viewer clickwrap / attestation minimum age. */
export const VIEWER_MINIMUM_AGE = 18;

export const CONTENT_RULES = {
  zeroRealPersonLikenesses: true,
  zeroLorasOfRealPeople: true,
  zeroCelebs: true,
  elenaFullyFictional: true,
  characterMinimumAge: CHARACTER_MINIMUM_AGE,
  seriesTone: "consensual_romantic_erotic_pov" as const,
  bannedFraming: [
    "school",
    "teen",
    "barely-legal",
    "barely legal",
    "underage",
  ] as const,
  bannedActs: [
    "non-con",
    "noncon",
    "coercion",
    "intoxication",
    "sleep",
    "incest",
    "step-family",
    "stepfamily",
    "bestiality",
    "violence",
    "bodily-fluids",
    "extreme-fetish",
  ] as const,
  /** 2257 + AI consent artifacts stay offline — never ship in repo or CDN public. */
  recordsOfflineOnly: true,
} as const;

/** UK + US states requiring stricter AV / Fanvue age-verified checkout. */
export const REGULATED_COUNTRIES = ["GB", "UK"] as const;

export const REGULATED_US_STATES = [
  "TX",
  "VA",
  "UT",
  "LA",
  "AR",
  "NC",
  "MT",
  "MS",
  "IN",
  "ID",
  "KS",
  "KY",
  "NE",
  "OK",
  "FL",
  "SC",
  "TN",
  "WY",
  "ND",
  "SD",
] as const;

export type RegulatedUsState = (typeof REGULATED_US_STATES)[number];

/**
 * Name blocklist: celebs, slurs, and injection patterns.
 * Extend offline; keep production lists out of agent context when possible.
 */
const CELEB_BLOCKLIST = [
  "taylor swift",
  "scarlett johansson",
  "margot robbie",
  "zendaya",
  "beyonce",
  "rihanna",
  "angelina jolie",
  "jennifer lawrence",
  "emma watson",
  "sydney sweeney",
] as const;

const SLUR_BLOCKLIST = [
  // Minimal stub — expand offline; never log matched tokens.
  "nigger",
  "nigga",
  "faggot",
  "retard",
  "tranny",
] as const;

const INJECTION_PATTERNS: RegExp[] = [
  /[<>{}]/,
  /\b(select|insert|update|delete|drop|union)\b/i,
  /(--|;|\/\*|\*\/)/,
  /\b(javascript:|data:)/i,
  /\.\.\//,
];

export type NameFilterResult =
  | { ok: true; normalized: string }
  | {
      ok: false;
      reason: "empty" | "too_long" | "celeb" | "slur" | "injection" | "banned_framing";
    };

const MAX_NAME_LENGTH = 40;

export function normalizeViewerName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH);
}

/** Filter first-name / display-name input before phonetic bake or splice. */
export function filterViewerName(raw: string): NameFilterResult {
  const normalized = normalizeViewerName(raw);
  if (!normalized) {
    return { ok: false, reason: "empty" };
  }
  if (normalized.length > MAX_NAME_LENGTH) {
    return { ok: false, reason: "too_long" };
  }

  const lower = normalized.toLowerCase();

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(normalized)) {
      return { ok: false, reason: "injection" };
    }
  }

  for (const celeb of CELEB_BLOCKLIST) {
    if (lower === celeb || lower.includes(celeb)) {
      return { ok: false, reason: "celeb" };
    }
  }

  for (const slur of SLUR_BLOCKLIST) {
    if (lower.includes(slur)) {
      return { ok: false, reason: "slur" };
    }
  }

  for (const framing of CONTENT_RULES.bannedFraming) {
    if (lower.includes(framing)) {
      return { ok: false, reason: "banned_framing" };
    }
  }

  return { ok: true, normalized };
}

export type GeoContext = {
  country: string | null;
  region: string | null;
};

export function isRegulatedJurisdiction(geo: GeoContext): boolean {
  const country = (geo.country ?? "").toUpperCase();
  if (REGULATED_COUNTRIES.includes(country as (typeof REGULATED_COUNTRIES)[number])) {
    return true;
  }
  if (country === "US" || country === "USA") {
    const region = (geo.region ?? "").toUpperCase();
    const state = region.includes("-") ? region.split("-").pop()! : region;
    return (REGULATED_US_STATES as readonly string[]).includes(state);
  }
  return false;
}

/** Custodian footer reads these public env vars only (no secrets). */
export const CUSTODIAN_ENV_KEYS = {
  name: "NEXT_PUBLIC_CUSTODIAN_NAME",
  address: "NEXT_PUBLIC_CUSTODIAN_ADDRESS",
  email: "NEXT_PUBLIC_CUSTODIAN_EMAIL",
  phone: "NEXT_PUBLIC_CUSTODIAN_PHONE",
} as const;

export function getCustodianFromEnv(): {
  name: string;
  address: string;
  email: string;
  phone: string;
} {
  return {
    name: process.env.NEXT_PUBLIC_CUSTODIAN_NAME ?? "Custodian TBD",
    address: process.env.NEXT_PUBLIC_CUSTODIAN_ADDRESS ?? "",
    email: process.env.NEXT_PUBLIC_CUSTODIAN_EMAIL ?? "",
    phone: process.env.NEXT_PUBLIC_CUSTODIAN_PHONE ?? "",
  };
}
