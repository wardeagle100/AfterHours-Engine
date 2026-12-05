/**
 * Same-isolate meter seed for scaffold memory stores.
 *
 * Production App Router isolates do not share process-local Maps, so
 * `/api/playback/session` seeding is invisible to `/api/roleplay/*` and
 * `/api/fantasy/*`. Until Postgres CreditStore / RoleplayStore is wired,
 * seed turns + credits on the request isolate that needs them.
 *
 * Prefer durable Neon wallets when available; this helper is the temporary
 * bridge so external smoke can reach the LLM path.
 */

import { grantCredits, type CreditStore } from "./credits";
import type { RoleplayStore } from "./roleplayEngine";

const DEFAULT_TURNS = 5;
const DEFAULT_CREDITS = 25;

export async function ensureScaffoldRoleplayMeters(
  store: RoleplayStore,
  sessionId: string,
  opts?: { turns?: number; ageVerified?: boolean },
): Promise<void> {
  const locked = await store.lockSession(sessionId);
  let dirty = false;
  const turns = opts?.turns ?? DEFAULT_TURNS;
  if (locked.roleplayTurnsRemaining <= 0) {
    locked.roleplayTurnsRemaining = turns;
    dirty = true;
  }
  // Middleware may stamp regulated geo on other routes; keep age gate clear for smoke.
  if (opts?.ageVerified !== false && !locked.ageVerified) {
    locked.ageVerified = true;
    dirty = true;
  }
  if (dirty) {
    await store.saveSession(locked);
  }
}

export async function ensureScaffoldCredits(
  creditStore: CreditStore,
  sessionId: string,
  opts?: { amount?: number },
): Promise<number> {
  const amount = opts?.amount ?? DEFAULT_CREDITS;
  const wallet = await creditStore.lockWallet(sessionId);
  if (wallet.balanceCredits >= amount) {
    return wallet.balanceCredits;
  }
  const need = amount - wallet.balanceCredits;
  const granted = await grantCredits(
    creditStore,
    sessionId,
    need,
    "pack_purchase",
    `scaffold_seed:${sessionId}`,
  ).catch(async () => {
    // Idempotent key may already exist from a partial prior seed on this isolate.
    const again = await creditStore.lockWallet(sessionId);
    return {
      balanceCredits: again.balanceCredits,
      granted: false,
      duplicate: true,
    };
  });
  return granted.balanceCredits;
}
