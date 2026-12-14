import { getRoleplayStore } from "./fantasyStoreSingleton";
import { trustedGeoFromHeaders } from "./requestGeo";
import {
  createViewerSession,
  getViewerSession,
  type ViewerSessionRecord,
} from "./viewerSessionStore";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Viewer sessions live in per-instance memory on serverless, so a follow-up
 * request can land on an instance that never saw the session (404 → dead
 * buttons). Rebuild the session from the durable viewer_sessions row and this
 * request's trusted geo instead. Anonymous: no PII, only flags.
 */
export async function resolveViewerSession(
  sessionId: string | null | undefined,
  headers: Headers,
): Promise<ViewerSessionRecord | null> {
  const id = sessionId?.trim();
  if (!id) return null;
  const existing = getViewerSession(id);
  if (existing) return existing;
  if (!UUID_RE.test(id)) return null;

  const geo = trustedGeoFromHeaders(headers);
  let regulated = geo.regulated;
  let ageVerified = false;
  let provider: string | null = null;
  try {
    const row = await getRoleplayStore().lockSession(id);
    regulated = regulated || row.regulated;
    ageVerified = row.ageVerified;
    provider = row.ageVerificationProvider ?? null;
  } catch (err) {
    console.error("[viewerSession] restore from store failed", err);
  }

  return createViewerSession({
    sessionId: id,
    regulated,
    ageVerified,
    ageClickwrap: ageVerified,
    flags: provider ? { age_verification_provider: provider } : {},
  });
}
