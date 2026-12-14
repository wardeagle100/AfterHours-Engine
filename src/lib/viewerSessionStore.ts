/**
 * Process-local viewer session scaffold (replace with Postgres viewer_sessions).
 */

export type ViewerSessionRecord = {
  sessionId: string;
  anonymousKey: string;
  displayName: string;
  phoneticKey: string;
  ttsSpelling: string;
  regulated: boolean;
  ageClickwrap: boolean;
  ageVerified: boolean;
  hasEntitlement: boolean;
  currentNodeId: string;
  flags: Record<string, string>;
  creditBalance: number;
  roleplayTurnsRemaining: number;
  activePersona: string | null;
  referredByCode: string | null;
  utmSource: string | null;
  contactEmail: string | null;
  telegramHandle: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const globalStore = globalThis as unknown as {
  __ahViewerSessions?: Map<string, ViewerSessionRecord>;
};

function map(): Map<string, ViewerSessionRecord> {
  if (!globalStore.__ahViewerSessions) {
    globalStore.__ahViewerSessions = new Map();
  }
  return globalStore.__ahViewerSessions;
}

function newId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `sess_${Date.now()}_${Math.random().toString(16).slice(2)}`
  );
}

export function createViewerSession(opts?: {
  sessionId?: string;
  ageClickwrap?: boolean;
  flags?: Record<string, string>;
  displayName?: string;
  phoneticKey?: string;
  ttsSpelling?: string;
  regulated?: boolean;
  ageVerified?: boolean;
  entryNodeId?: string;
  referredByCode?: string | null;
  utmSource?: string | null;
}): ViewerSessionRecord {
  const displayName = opts?.displayName?.trim() || "Guest";
  const phoneticKey =
    opts?.phoneticKey?.trim().toLowerCase() || displayName.toLowerCase();
  const now = new Date();
  const record: ViewerSessionRecord = {
    sessionId: opts?.sessionId ?? newId(),
    anonymousKey: newId(),
    displayName,
    phoneticKey,
    ttsSpelling: opts?.ttsSpelling?.trim() || displayName,
    regulated: Boolean(opts?.regulated),
    ageClickwrap: Boolean(opts?.ageClickwrap),
    ageVerified: Boolean(opts?.ageVerified),
    hasEntitlement: false,
    currentNodeId: opts?.entryNodeId ?? "bar_intro",
    flags: { ...(opts?.flags ?? {}) },
    creditBalance: 10,
    /** Cold-start 0 — 3 free turns grant after Elena says their name in Ep1. */
    roleplayTurnsRemaining: 0,
    activePersona: null,
    referredByCode: opts?.referredByCode?.trim() || null,
    utmSource: opts?.utmSource?.trim() || null,
    contactEmail: null,
    telegramHandle: null,
    createdAt: now,
    updatedAt: now,
  };
  map().set(record.sessionId, record);
  return clone(record);
}

export function getViewerSession(
  sessionId: string,
): ViewerSessionRecord | null {
  const row = map().get(sessionId);
  return row ? clone(row) : null;
}

export function updateViewerSession(
  sessionId: string,
  patch: Partial<ViewerSessionRecord>,
): ViewerSessionRecord | null {
  const cur = map().get(sessionId);
  if (!cur) return null;
  const next: ViewerSessionRecord = {
    ...cur,
    ...patch,
    flags: patch.flags ? { ...patch.flags } : { ...cur.flags },
    updatedAt: new Date(),
  };
  map().set(sessionId, next);
  return clone(next);
}

/** First-touch only: set referral/utm when currently null. */
export function applyFirstTouchAttribution(
  sessionId: string,
  attrs: { referredByCode?: string | null; utmSource?: string | null },
): ViewerSessionRecord | null {
  const cur = map().get(sessionId);
  if (!cur) return null;
  const patch: Partial<ViewerSessionRecord> = {};
  if (!cur.referredByCode && attrs.referredByCode?.trim()) {
    patch.referredByCode = attrs.referredByCode.trim().slice(0, 64);
  }
  if (!cur.utmSource && attrs.utmSource?.trim()) {
    patch.utmSource = attrs.utmSource.trim().slice(0, 128);
  }
  if (Object.keys(patch).length === 0) return clone(cur);
  return updateViewerSession(sessionId, patch);
}

export function assertSessionIsolation(
  requestSessionId: string,
  resourceSessionId: string,
): boolean {
  return requestSessionId === resourceSessionId;
}

export function resetViewerSessions(): void {
  map().clear();
}

function clone(record: ViewerSessionRecord): ViewerSessionRecord {
  return { ...record, flags: { ...record.flags } };
}

export function toPublicSession(session: ViewerSessionRecord) {
  return {
    sessionId: session.sessionId,
    displayName: session.displayName,
    phoneticKey: session.phoneticKey,
    ttsSpelling: session.ttsSpelling,
    regulated: session.regulated,
    ageClickwrap: session.ageClickwrap,
    ageVerified: session.ageVerified,
    hasEntitlement: session.hasEntitlement,
    currentNodeId: session.currentNodeId,
    flags: session.flags,
    creditBalance: session.creditBalance,
    roleplayTurnsRemaining: session.roleplayTurnsRemaining,
    activePersona: session.activePersona,
    referredByCode: session.referredByCode,
    utmSource: session.utmSource,
    contactEmail: session.contactEmail,
    telegramHandle: session.telegramHandle,
  };
}
