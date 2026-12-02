/**
 * Process-local scaffold stores (replace with Postgres CreditStore / FantasyJobStore / RoleplayStore).
 * Unit tests should create their own stores — not this singleton.
 */

import { createMemoryCreditStore } from "./credits";
import { createMemoryFantasyJobStore } from "./fantasyJobs";
import { createMemoryRoleplayStore } from "./roleplayEngine";

const globalForFantasy = globalThis as unknown as {
  __ahCreditStore?: ReturnType<typeof createMemoryCreditStore>;
  __ahFantasyJobStore?: ReturnType<typeof createMemoryFantasyJobStore>;
  __ahRoleplayStore?: ReturnType<typeof createMemoryRoleplayStore>;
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
