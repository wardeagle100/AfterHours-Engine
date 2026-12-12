/**
 * Credit wallets + ledger (migrations/004).
 * reserveCredits uses SELECT … FOR UPDATE semantics via CreditStore.
 * grantCredits is idempotent on reference_key.
 */

export const CREDIT_COSTS = {
  storyboard: 2,
  animate: 8,
  roleplayTurn: 1,
  roleplayVoice: 2,
} as const;

export type CreditReason =
  | "pack_purchase"
  | "storyboard_hold"
  | "animate_hold"
  | "job_refund"
  | "storyboard_refund"
  | "animate_refund"
  | "roleplay_turn_hold"
  | "roleplay_voice_hold"
  | "roleplay_turn_refund"
  | "roleplay_voice_refund";

export type CreditLedgerEntry = {
  id: string;
  sessionId: string;
  deltaCredits: number;
  reason: CreditReason | string;
  referenceKey: string;
  createdAt: Date;
};

export type CreditWallet = {
  sessionId: string;
  balanceCredits: number;
  updatedAt: Date;
};

/** Store contract — Postgres implements FOR UPDATE; memory store serializes. */
export type CreditStore = {
  /** Lock wallet row (FOR UPDATE), create with 0 if missing. */
  lockWallet(sessionId: string): Promise<CreditWallet>;
  saveWallet(wallet: CreditWallet): Promise<void>;
  findLedgerByReference(referenceKey: string): Promise<CreditLedgerEntry | null>;
  insertLedger(entry: CreditLedgerEntry): Promise<void>;
};

export class InsufficientCreditsError extends Error {
  readonly code = "insufficient_credits" as const;
  constructor(
    readonly sessionId: string,
    readonly required: number,
    readonly available: number,
  ) {
    super(
      `Insufficient credits: need ${required}, have ${available} (session ${sessionId})`,
    );
    this.name = "InsufficientCreditsError";
  }
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `cred_${Date.now()}_${Math.random()}`;
}

/**
 * Debit credits under a row lock. Idempotent on referenceKey —
 * replaying the same key returns the prior wallet balance without double-debit.
 */
export async function reserveCredits(
  store: CreditStore,
  sessionId: string,
  amount: number,
  reason: CreditReason,
  referenceKey: string,
): Promise<{ balanceCredits: number; reserved: boolean; duplicate: boolean }> {
  if (amount <= 0) {
    throw new Error("reserveCredits amount must be positive");
  }

  const existing = await store.findLedgerByReference(referenceKey);
  if (existing) {
    const wallet = await store.lockWallet(sessionId);
    return {
      balanceCredits: wallet.balanceCredits,
      reserved: false,
      duplicate: true,
    };
  }

  const wallet = await store.lockWallet(sessionId);
  if (wallet.balanceCredits < amount) {
    throw new InsufficientCreditsError(
      sessionId,
      amount,
      wallet.balanceCredits,
    );
  }

  wallet.balanceCredits -= amount;
  wallet.updatedAt = new Date();
  await store.saveWallet(wallet);
  await store.insertLedger({
    id: newId(),
    sessionId,
    deltaCredits: -amount,
    reason,
    referenceKey,
    createdAt: new Date(),
  });

  return {
    balanceCredits: wallet.balanceCredits,
    reserved: true,
    duplicate: false,
  };
}

/**
 * Credit back a prior hold. Idempotent on referenceKey
 * (typically `job_refund:<jobId>:<mode>`).
 */
export async function refundCredits(
  store: CreditStore,
  sessionId: string,
  amount: number,
  reason: CreditReason,
  referenceKey: string,
): Promise<{ balanceCredits: number; refunded: boolean; duplicate: boolean }> {
  if (amount <= 0) {
    throw new Error("refundCredits amount must be positive");
  }

  const existing = await store.findLedgerByReference(referenceKey);
  if (existing) {
    const wallet = await store.lockWallet(sessionId);
    return {
      balanceCredits: wallet.balanceCredits,
      refunded: false,
      duplicate: true,
    };
  }

  const wallet = await store.lockWallet(sessionId);
  wallet.balanceCredits += amount;
  wallet.updatedAt = new Date();
  await store.saveWallet(wallet);
  await store.insertLedger({
    id: newId(),
    sessionId,
    deltaCredits: amount,
    reason,
    referenceKey,
    createdAt: new Date(),
  });

  return {
    balanceCredits: wallet.balanceCredits,
    refunded: true,
    duplicate: false,
  };
}

/**
 * Grant purchased pack credits. Idempotent on referenceKey
 * (e.g. payment id / Fanvue purchase_reference).
 */
export async function grantCredits(
  store: CreditStore,
  sessionId: string,
  amount: number,
  reason: CreditReason | string,
  referenceKey: string,
): Promise<{ balanceCredits: number; granted: boolean; duplicate: boolean }> {
  if (amount <= 0) {
    throw new Error("grantCredits amount must be positive");
  }

  const existing = await store.findLedgerByReference(referenceKey);
  if (existing) {
    const wallet = await store.lockWallet(sessionId);
    return {
      balanceCredits: wallet.balanceCredits,
      granted: false,
      duplicate: true,
    };
  }

  const wallet = await store.lockWallet(sessionId);
  wallet.balanceCredits += amount;
  wallet.updatedAt = new Date();
  await store.saveWallet(wallet);
  await store.insertLedger({
    id: newId(),
    sessionId,
    deltaCredits: amount,
    reason,
    referenceKey,
    createdAt: new Date(),
  });

  return {
    balanceCredits: wallet.balanceCredits,
    granted: true,
    duplicate: false,
  };
}

/** In-memory CreditStore for unit tests / scaffold (serializes like FOR UPDATE). */
export function createMemoryCreditStore(): CreditStore & {
  getBalance(sessionId: string): number;
  reset(): void;
} {
  const wallets = new Map<string, CreditWallet>();
  const ledger = new Map<string, CreditLedgerEntry>();
  let chain: Promise<unknown> = Promise.resolve();

  function serialize<T>(fn: () => Promise<T>): Promise<T> {
    const next = chain.then(fn, fn);
    chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  return {
    lockWallet(sessionId) {
      return serialize(async () => {
        let w = wallets.get(sessionId);
        if (!w) {
          w = {
            sessionId,
            balanceCredits: 0,
            updatedAt: new Date(),
          };
          wallets.set(sessionId, w);
        }
        return { ...w };
      });
    },
    saveWallet(wallet) {
      return serialize(async () => {
        wallets.set(wallet.sessionId, { ...wallet });
      });
    },
    findLedgerByReference(referenceKey) {
      return serialize(async () => ledger.get(referenceKey) ?? null);
    },
    insertLedger(entry) {
      return serialize(async () => {
        if (ledger.has(entry.referenceKey)) {
          throw new Error(`duplicate ledger key ${entry.referenceKey}`);
        }
        ledger.set(entry.referenceKey, { ...entry });
      });
    },
    getBalance(sessionId) {
      return wallets.get(sessionId)?.balanceCredits ?? 0;
    },
    reset() {
      wallets.clear();
      ledger.clear();
    },
  };
}
