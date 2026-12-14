import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { ROOM_412_EP1 } from "@/lib/episodeGraph";
import {
  createViewerSession,
  getViewerSession,
  toPublicSession,
  updateViewerSession,
} from "@/lib/viewerSessionStore";
import {
  getScaffoldCreditStore,
  getScaffoldRoleplayStore,
} from "@/lib/fantasyStoreSingleton";
import { grantCredits } from "@/lib/credits";
import { isRegulatedJurisdiction } from "@/config/compliance";
import { clientMayWriteEntitlement } from "@/lib/entitlement";

/**
 * POST /api/playback/session — create anonymous viewer session.
 * Captures first-touch referred_by_code / utm_source from body.
 * GET  /api/playback/session?sessionId= — fetch session snapshot.
 * PATCH /api/playback/session — age clickwrap / attribution stubs. Entitlement
 * and turns are never client-writable in production (2fans fulfilment only).
 */
export async function POST(request: Request) {
  // Next 15+: headers() is async. Middleware stamps x-ah-* (not x-ah-geo-*).
  const hdrs = await headers();
  const geoCountry =
    hdrs.get("x-ah-country") ||
    hdrs.get("x-ah-geo-country") ||
    hdrs.get("cf-ipcountry") ||
    hdrs.get("x-vercel-ip-country") ||
    null;
  const geoRegion =
    hdrs.get("x-ah-region") ||
    hdrs.get("x-ah-geo-region") ||
    hdrs.get("cf-region") ||
    hdrs.get("x-vercel-ip-country-region") ||
    null;
  const regulatedHeader = hdrs.get("x-ah-regulated");
  const geo = {
    country: geoCountry ? geoCountry.toUpperCase() : null,
    region: geoRegion ? geoRegion.toUpperCase() : null,
  };
  const regulatedFromGeo =
    regulatedHeader === "1" ||
    regulatedHeader === "true" ||
    isRegulatedJurisdiction(geo);

  let body: {
    displayName?: string;
    phoneticKey?: string;
    ttsSpelling?: string;
    regulated?: boolean;
    ageVerified?: boolean;
    referredByCode?: string;
    utmSource?: string;
    ref?: string;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    /* empty body ok */
  }

  // Prefer middleware/geo stamp over client body (clients must not self-clear regulation).
  const regulated =
    typeof body.regulated === "boolean"
      ? body.regulated || regulatedFromGeo
      : regulatedFromGeo;

  const session = createViewerSession({
    displayName: body.displayName,
    phoneticKey: body.phoneticKey,
    ttsSpelling: body.ttsSpelling,
    regulated,
    ageVerified: body.ageVerified,
    entryNodeId: ROOM_412_EP1.entryNodeId,
    referredByCode: body.referredByCode ?? body.ref,
    utmSource: body.utmSource,
  });

  const credits = getScaffoldCreditStore();
  await grantCredits(
    credits,
    session.sessionId,
    session.creditBalance,
    "pack_purchase",
    `scaffold_pack:${session.sessionId}`,
  ).catch(() => undefined);

  const rp = getScaffoldRoleplayStore();
  const locked = await rp.lockSession(session.sessionId);
  // Cold-start 0 turns — tease grant lands after Episode 1 name-say.
  locked.roleplayTurnsRemaining = 0;
  locked.teaseGranted = false;
  locked.regulated = session.regulated;
  locked.ageVerified = session.ageVerified;
  locked.geo = {
    country: geo.country,
    region: geo.region,
  };
  await rp.saveSession(locked);

  return NextResponse.json({
    ok: true,
    session: toPublicSession(session),
    episodeSlug: ROOM_412_EP1.slug,
  });
}

export async function GET(request: Request) {
  const sessionId = new URL(request.url).searchParams.get("sessionId")?.trim();
  if (!sessionId) {
    return NextResponse.json(
      { ok: false, error: "missing_sessionId" },
      { status: 400 },
    );
  }
  const session = getViewerSession(sessionId);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true, session: toPublicSession(session) });
}

export async function PATCH(request: Request) {
  let body: {
    sessionId?: string;
    ageClickwrap?: boolean;
    ageVerified?: boolean;
    hasEntitlement?: boolean;
    displayName?: string;
    phoneticKey?: string;
    referredByCode?: string;
    utmSource?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }
  const sessionId = body.sessionId?.trim();
  if (!sessionId) {
    return NextResponse.json(
      { ok: false, error: "missing_sessionId" },
      { status: 400 },
    );
  }

  if (
    body.hasEntitlement !== undefined &&
    !clientMayWriteEntitlement()
  ) {
    return NextResponse.json(
      { ok: false, error: "entitlement_not_client_writable" },
      { status: 403 },
    );
  }

  const existing = getViewerSession(sessionId);
  if (!existing) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }

  const patch: Parameters<typeof updateViewerSession>[1] = {};
  if (typeof body.ageClickwrap === "boolean") {
    patch.ageClickwrap = body.ageClickwrap;
  }
  if (typeof body.ageVerified === "boolean") {
    patch.ageVerified = body.ageVerified;
  }
  if (typeof body.hasEntitlement === "boolean") {
    patch.hasEntitlement = body.hasEntitlement;
  }
  if (body.displayName?.trim()) {
    patch.displayName = body.displayName.trim();
  }
  if (body.phoneticKey?.trim()) {
    patch.phoneticKey = body.phoneticKey.trim().toLowerCase();
  }
  // First-touch attribution only
  if (!existing.referredByCode && body.referredByCode?.trim()) {
    patch.referredByCode = body.referredByCode.trim().slice(0, 64);
  }
  if (!existing.utmSource && body.utmSource?.trim()) {
    patch.utmSource = body.utmSource.trim().slice(0, 128);
  }

  const session = updateViewerSession(sessionId, patch);
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "session_not_found" },
      { status: 404 },
    );
  }

  if (typeof body.ageVerified === "boolean") {
    const rp = getScaffoldRoleplayStore();
    const locked = await rp.lockSession(sessionId);
    locked.ageVerified = body.ageVerified;
    await rp.saveSession(locked);
  }

  return NextResponse.json({ ok: true, session: toPublicSession(session) });
}
