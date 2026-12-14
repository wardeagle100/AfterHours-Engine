import { NextResponse, type NextRequest } from "next/server";
import {
  isRegulatedJurisdiction,
  type GeoContext,
} from "@/config/compliance";

/** Cloudflare */
export const GEO_HEADER_COUNTRY = "cf-ipcountry";
export const GEO_HEADER_REGION = "cf-region";

/** Vercel */
export const VERCEL_GEO_COUNTRY = "x-vercel-ip-country";
export const VERCEL_GEO_REGION = "x-vercel-ip-country-region";

export type RequestGeo = GeoContext & {
  regulated: boolean;
};

export function readGeoFromHeaders(headers: Headers): RequestGeo {
  // Vercel overwrites its own geo headers; cf-* is client-sendable unless the
  // app really sits behind Cloudflare, so it is ignored on Vercel.
  const trustCf = process.env.VERCEL !== "1" || process.env.TRUST_CF_GEO === "1";
  const country =
    headers.get(VERCEL_GEO_COUNTRY) ??
    (trustCf
      ? (headers.get(GEO_HEADER_COUNTRY) ?? headers.get("CF-IPCountry"))
      : null) ??
    null;
  const region =
    headers.get(VERCEL_GEO_REGION) ??
    (trustCf
      ? (headers.get(GEO_HEADER_REGION) ?? headers.get("CF-Region"))
      : null) ??
    null;

  const geo: GeoContext = {
    country: country ? country.toUpperCase() : null,
    region: region ? region.toUpperCase() : null,
  };

  return {
    ...geo,
    regulated: isRegulatedJurisdiction(geo),
  };
}

/**
 * Edge middleware: stamp geo + regulated flag onto request/response headers
 * for downstream age-gate and checkout routing.
 *
 * - Public free path remains R-rated only.
 * - Day-1 live CTA is NOWPayments; Fanvue = Experiences + OAuth (no Checkout Links).
 * - Crypto unlock still requires age_verified (enforced in API / entitlement).
 */
export function middleware(request: NextRequest) {
  const geo = readGeoFromHeaders(request.headers);
  const requestHeaders = new Headers(request.headers);

  requestHeaders.set("x-ah-country", geo.country ?? "");
  requestHeaders.set("x-ah-region", geo.region ?? "");
  requestHeaders.set("x-ah-regulated", geo.regulated ? "1" : "0");

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("x-ah-country", geo.country ?? "");
  response.headers.set("x-ah-region", geo.region ?? "");
  response.headers.set("x-ah-regulated", geo.regulated ? "1" : "0");

  // Regulated geos may prefer Fanvue Experiences (AV via Fanvue); else NOWPayments.
  if (geo.regulated) {
    response.headers.set("x-ah-checkout-rail", "fanvue-experience");
  } else {
    response.headers.set("x-ah-checkout-rail", "nowpayments");
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
