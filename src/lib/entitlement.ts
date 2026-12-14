import { getTwoFansStore } from "./twofansStore";

/**
 * Entitlements are only ever granted server-side (2fans fulfilment, NOWPayments
 * IPN). The one client-writable path is the local dev unlock stub, which is
 * never available in production.
 */
export function clientMayWriteEntitlement(
  env: { NODE_ENV?: string } = process.env,
): boolean {
  return env.NODE_ENV !== "production";
}

/**
 * Session flag OR a paid, non-refunded 2fans order in the ledger, so an unlock
 * confirmed on one isolate is honoured on another.
 */
export async function hasEffectiveEntitlement(session: {
  sessionId: string;
  hasEntitlement: boolean;
}): Promise<boolean> {
  if (session.hasEntitlement) return true;
  try {
    return Boolean(await getTwoFansStore()?.hasActiveUnlock(session.sessionId));
  } catch (err) {
    console.error("[entitlement] ledger lookup failed", err);
    return false;
  }
}
