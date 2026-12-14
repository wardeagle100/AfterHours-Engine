/**
 * 2fans `?m=` externalRef <-> Neon/viewer sessionId mapping.
 *
 * 2fans accepts 1-32 chars of [A-Za-z0-9_-]. A canonical 36-char UUID does not
 * fit, but the same UUID without hyphens is exactly 32 hex chars. The mapping
 * is lossless in both directions, so webhooks and polling resolve to the same
 * Neon `viewer_sessions.id` the buyer started checkout from.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REF_RE = /^[0-9a-f]{32}$/;
const EXTERNAL_REF_CHARSET_RE = /^[A-Za-z0-9_-]{1,32}$/;

/** True when `value` is a canonical (hyphenated) UUID. */
export function isSessionUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim().toLowerCase());
}

/** True when `value` satisfies the 2fans externalRef contract. */
export function isValidExternalRef(value: unknown): value is string {
  return typeof value === "string" && EXTERNAL_REF_CHARSET_RE.test(value);
}

/** UUID sessionId -> 32-char externalRef; null when not a UUID. */
export function sessionIdToExternalRef(sessionId: unknown): string | null {
  if (typeof sessionId !== "string") return null;
  const normalized = sessionId.trim().toLowerCase();
  if (!UUID_RE.test(normalized)) return null;
  return normalized.replace(/-/g, "");
}

/** 32-hex externalRef -> canonical lowercase UUID; null when not one of ours. */
export function externalRefToSessionId(ref: unknown): string | null {
  if (typeof ref !== "string") return null;
  const normalized = ref.trim().toLowerCase();
  if (!REF_RE.test(normalized)) return null;
  return [
    normalized.slice(0, 8),
    normalized.slice(8, 12),
    normalized.slice(12, 16),
    normalized.slice(16, 20),
    normalized.slice(20),
  ].join("-");
}
