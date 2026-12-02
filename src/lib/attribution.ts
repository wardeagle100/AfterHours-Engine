/**
 * First-visit attribution helpers (?ref= / utm_source).
 */

export type AttributionCapture = {
  referredByCode: string | null;
  utmSource: string | null;
};

const REF_KEY = "ah_ref";
const UTM_KEY = "ah_utm_source";

export function parseAttributionFromSearch(
  search: string | URLSearchParams,
): AttributionCapture {
  const params =
    typeof search === "string"
      ? new URLSearchParams(
          search.startsWith("?") ? search.slice(1) : search,
        )
      : search;

  const ref =
    params.get("ref")?.trim() ||
    params.get("referred_by")?.trim() ||
    null;
  const utm =
    params.get("utm_source")?.trim() ||
    params.get("utmSource")?.trim() ||
    null;

  return {
    referredByCode: ref ? ref.slice(0, 64) : null,
    utmSource: utm ? utm.slice(0, 128) : null,
  };
}

/** Persist first-touch attribution in sessionStorage (browser). */
export function captureAttributionInBrowser(
  search: string = typeof window !== "undefined" ? window.location.search : "",
): AttributionCapture {
  const parsed = parseAttributionFromSearch(search);
  if (typeof window === "undefined") return parsed;

  if (parsed.referredByCode && !sessionStorage.getItem(REF_KEY)) {
    sessionStorage.setItem(REF_KEY, parsed.referredByCode);
  }
  if (parsed.utmSource && !sessionStorage.getItem(UTM_KEY)) {
    sessionStorage.setItem(UTM_KEY, parsed.utmSource);
  }

  return {
    referredByCode:
      sessionStorage.getItem(REF_KEY) || parsed.referredByCode,
    utmSource: sessionStorage.getItem(UTM_KEY) || parsed.utmSource,
  };
}

export function readStoredAttribution(): AttributionCapture {
  if (typeof window === "undefined") {
    return { referredByCode: null, utmSource: null };
  }
  return {
    referredByCode: sessionStorage.getItem(REF_KEY),
    utmSource: sessionStorage.getItem(UTM_KEY),
  };
}
