import { NextResponse } from "next/server";
import { getRoleplayStore } from "./fantasyStoreSingleton";
import type { RoleplayStore } from "./roleplayEngine";
import { trustedGeoFromHeaders } from "./requestGeo";
import { getViewerSession } from "./viewerSessionStore";
import {
  effectiveAgeVerified,
  isSelfAttestedProvider,
  requireThirdPartyIdv,
} from "./ageVerification";

/**
 * Server-side regulated-jurisdiction gate (GB + 27 US states): the session is
 * regulated if this request's trusted geo says so OR it was ever flagged
 * regulated (sticky, persisted on the roleplay/Pg store). Regulated sessions
 * need a server-set age_verified before Phone turns or Direct Fantasy.
 */
export async function evaluateAgeGate(
  headers: Headers,
  sessionId: string,
  store: RoleplayStore = getRoleplayStore(),
): Promise<{ allowed: boolean; regulated: boolean }> {
  const geo = trustedGeoFromHeaders(headers);
  const viewer = getViewerSession(sessionId);

  let row: Awaited<ReturnType<RoleplayStore["lockSession"]>> | null = null;
  try {
    row = await store.lockSession(sessionId);
  } catch (err) {
    console.error("[ageGate] session lookup failed", err);
  }

  const regulated = Boolean(geo.regulated || viewer?.regulated || row?.regulated);
  if (!regulated) return { allowed: true, regulated: false };

  if (row && (!row.regulated || (geo.regulated && !row.geo.country))) {
    row.regulated = true;
    if (geo.regulated) row.geo = { country: geo.country, region: geo.region };
    try {
      await store.saveSession(row);
    } catch (err) {
      console.error("[ageGate] failed to persist regulated flag", err);
    }
  }

  const rowVerified = Boolean(
    row?.ageVerified &&
      !(requireThirdPartyIdv() && isSelfAttestedProvider(row.ageVerificationProvider)),
  );
  const verified = Boolean((viewer && effectiveAgeVerified(viewer)) || rowVerified);
  return { allowed: verified, regulated: true };
}

/** Returns a 403 response when a regulated session is not age verified. */
export async function requireAgeGate(
  request: Request,
  sessionId: string,
  store?: RoleplayStore,
): Promise<NextResponse | null> {
  const gate = await evaluateAgeGate(request.headers, sessionId, store);
  if (gate.allowed) return null;
  return NextResponse.json(
    { ok: false, error: "age_verification_required", requires: "age_gate" },
    { status: 403 },
  );
}
