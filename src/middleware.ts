import { NextResponse, type NextRequest } from "next/server";
import {
  isRegulatedJurisdiction,
  type GeoContext,
} from "@/config/compliance";

export const GEO_HEADER_COUNTRY = "cf-ipcountry";
export const GEO_HEADER_REGION = "cf-region";

export type RequestGeo = GeoContext & {
  regulated: boolean;
};

export function readGeoFromHeaders(headers: Headers): RequestGeo {
  const country =
    headers.get(GEO_HEADER_COUNTRY) ??
    headers.get("CF-IPCountry") ??
    null;
  const region =
    headers.get(GEO_HEADER_REGION) ??
    headers.get("CF-Region") ??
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
 * - Day-1 live CTA is NOWPayments; Fanvue Checkout Links gated by
 *   FANVUE_CHECKOUT_APPROVED (default false). When approved, regulated geos
 *   may prefer Fanvue AV checkout (x-ah-checkout-rail hint).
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

  // Hint preferred rail for regulated geos once Fanvue adult Checkout Links approved.
  const fanvueApproved =
    process.env.FANVUE_CHECKOUT_APPROVED?.trim().toLowerCase() === "true" ||
    process.env.FANVUE_CHECKOUT_APPROVED?.trim() === "1";
  if (geo.regulated && fanvueApproved) {
    response.headers.set("x-ah-checkout-rail", "fanvue-av");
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
