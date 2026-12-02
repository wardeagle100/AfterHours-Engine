/**
 * Process-local scaffold stores (replace with Postgres CreditStore / FantasyJobStore).
 * Unit tests should create their own stores — not this singleton.
 */

import { createMemoryCreditStore } from "./credits";
import { createMemoryFantasyJobStore } from "./fantasyJobs";

const globalForFantasy = globalThis as unknown as {
  __ahCreditStore?: ReturnType<typeof createMemoryCreditStore>;
  __ahFantasyJobStore?: ReturnType<typeof createMemoryFantasyJobStore>;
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
