/**
 * Process-local scaffold stores, with optional Neon (DATABASE_URL) durability.
 * Scaffold path must not brick Production — Neon failures fall back to memory.
 */

import { createMemoryCreditStore, type CreditStore } from "./credits";
import { createMemoryFantasyJobStore } from "./fantasyJobs";
import {
  createMemoryRoleplayStore,
  type RoleplayStore,
} from "./roleplayEngine";
import { getPool, hasDatabaseUrl } from "./db";
import { createPgCreditStore, createPgRoleplayStore } from "./pgStores";

const globalForFantasy = globalThis as unknown as {
  __ahCreditStore?: ReturnType<typeof createMemoryCreditStore>;
  __ahFantasyJobStore?: ReturnType<typeof createMemoryFantasyJobStore>;
  __ahRoleplayStore?: ReturnType<typeof createMemoryRoleplayStore>;
  __ahPgCreditStore?: CreditStore;
  __ahPgRoleplayStore?: RoleplayStore & {
    grantTeaseTurns(
      sessionId: string,
      turns: number,
    ): Promise<{ granted: boolean; turnsRemaining: number }>;
  };
  __ahPreferNeon?: boolean;
};

export function getScaffoldCreditStore() {
  if (!globalForFantasy.__ahCreditStore) {
    globalForFantasy.__ahCreditStore = createMemoryCreditStore();
  }
  return globalForFantasy.__ahCreditStore;
}

export function getScaffoldFantasyJobStore() {
  if (!globalForFantasy.__ahFantasyJobStore) {
    globalForFantasy.__ahFantasyJobStore = createMemoryFantasyJobStore();
  }
  return globalForFantasy.__ahFantasyJobStore;
}

export function getScaffoldRoleplayStore() {
  if (!globalForFantasy.__ahRoleplayStore) {
    globalForFantasy.__ahRoleplayStore = createMemoryRoleplayStore();
  }
  return globalForFantasy.__ahRoleplayStore;
}

/**
 * Prefer Neon CreditStore when DATABASE_URL is set; otherwise memory scaffold.
 * Callers should treat this as best-effort durable.
 */
export function getCreditStore(): CreditStore {
  if (!hasDatabaseUrl()) return getScaffoldCreditStore();
  const pool = getPool();
  if (!pool) return getScaffoldCreditStore();
  if (!globalForFantasy.__ahPgCreditStore) {
    globalForFantasy.__ahPgCreditStore = createPgCreditStore(pool);
  }
  return globalForFantasy.__ahPgCreditStore;
}

export function getRoleplayStore(): RoleplayStore & {
  grantTeaseTurns?(
    sessionId: string,
    turns: number,
  ): Promise<{ granted: boolean; turnsRemaining: number }>;
} {
  if (!hasDatabaseUrl()) return getScaffoldRoleplayStore();
  const pool = getPool();
  if (!pool) return getScaffoldRoleplayStore();
  if (!globalForFantasy.__ahPgRoleplayStore) {
    globalForFantasy.__ahPgRoleplayStore = createPgRoleplayStore(pool);
  }
  return globalForFantasy.__ahPgRoleplayStore;
}

/** Grant 3-turn tease on memory or Neon store. */
export async function grantRoleplayTeaseTurns(
  sessionId: string,
  turns: number,
): Promise<{ granted: boolean; turnsRemaining: number }> {
  const store = getRoleplayStore();
  if (typeof store.grantTeaseTurns === "function") {
    try {
      return await store.grantTeaseTurns(sessionId, turns);
    } catch (err) {
      console.error("[tease] neon grant failed; scaffold fallback", err);
      return getScaffoldRoleplayStore().grantTeaseTurns(sessionId, turns);
    }
  }
  return getScaffoldRoleplayStore().grantTeaseTurns(sessionId, turns);
}
