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
  displayName?: string;
  phoneticKey?: string;
  ttsSpelling?: string;
  regulated?: boolean;
  ageVerified?: boolean;
  entryNodeId?: string;
}): ViewerSessionRecord {
  const displayName = opts?.displayName?.trim() || "Guest";
  const phoneticKey =
    opts?.phoneticKey?.trim().toLowerCase() || displayName.toLowerCase();
  const now = new Date();
  const record: ViewerSessionRecord = {
    sessionId: newId(),
    anonymousKey: newId(),
    displayName,
    phoneticKey,
    ttsSpelling: opts?.ttsSpelling?.trim() || displayName,
    regulated: Boolean(opts?.regulated),
    ageClickwrap: false,
    ageVerified: Boolean(opts?.ageVerified),
    hasEntitlement: false,
    currentNodeId: opts?.entryNodeId ?? "bar_intro",
    flags: {},
    creditBalance: 10,
    roleplayTurnsRemaining: 5,
    activePersona: null,
    createdAt: now,
    updatedAt: now,
  };
  map().set(record.sessionId, record);
  return { ...record, flags: { ...record.flags } };
}

export function getViewerSession(
  sessionId: string,
): ViewerSessionRecord | null {
  const row = map().get(sessionId);
  return row ? { ...row, flags: { ...row.flags } } : null;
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
  return { ...next, flags: { ...next.flags } };
}

export function resetViewerSessions(): void {
  map().clear();
}
