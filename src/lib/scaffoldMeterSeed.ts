/**
 * Same-isolate meter seed for scaffold memory stores.
 *
 * Production App Router isolates do not share process-local Maps, so
 * `/api/playback/session` seeding is invisible to `/api/roleplay/*` and
 * `/api/fantasy/*`. Until Neon stores are always warm, seed credits on the
 * request isolate that needs them.
 *
 * 3-turn tease: do NOT auto-refill roleplayTurnsRemaining when it hits 0 —
 * that would brick the Turn-3 paywall. Turns come from name-say grant only.
 */

import { grantCredits, type CreditStore } from "./credits";
import type { RoleplayStore } from "./roleplayEngine";

const DEFAULT_CREDITS = 25;

/**
 * Ensure age gate is clear for smoke when not regulated; never refill turns.
 */
export async function ensureScaffoldRoleplayMeters(
  store: RoleplayStore,
  sessionId: string,
  opts?: { ageVerified?: boolean },
): Promise<void> {
  const locked = await store.lockSession(sessionId);
  let dirty = false;
  // Middleware may stamp regulated geo on other routes; keep age gate clear for smoke.
  if (opts?.ageVerified !== false && !locked.ageVerified && !locked.regulated) {
    locked.ageVerified = true;
    dirty = true;
  }
  // Cold-start: leave roleplayTurnsRemaining at 0 until Episode 1 name-say grants tease.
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
