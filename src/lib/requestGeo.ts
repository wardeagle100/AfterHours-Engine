import { isRegulatedJurisdiction, type GeoContext } from "@/config/compliance";

export type TrustedGeo = GeoContext & { regulated: boolean };

/**
 * Geo for compliance decisions. Reads only headers the platform or our
 * middleware stamps (x-ah-* is overwritten by middleware on every request;
 * x-vercel-ip-* is set by Vercel). Never cf-ipcountry or other client-sendable
 * headers: the app is served directly from Vercel, so those are spoofable.
 */
export function trustedGeoFromHeaders(headers: Headers): TrustedGeo {
  const country =
    headers.get("x-ah-country") || headers.get("x-vercel-ip-country") || null;
  const region =
    headers.get("x-ah-region") ||
    headers.get("x-vercel-ip-country-region") ||
    null;
  const geo: GeoContext = {
    country: country ? country.toUpperCase() : null,
    region: region ? region.toUpperCase() : null,
  };
  return { ...geo, regulated: isRegulatedJurisdiction(geo) };
}
