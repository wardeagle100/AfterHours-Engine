/**
 * 2fans order ledger + webhook dedupe store.
 *
 * Neon (pg Pool) is the production implementation; the memory implementation
 * backs unit tests and local dev without DATABASE_URL. Every mutation is
 * idempotent on orderId / eventId.
 */

import type { Pool } from "pg";
import { getPool } from "./db";
import type { createMemoryRoleplayStore } from "./roleplayEngine";
import { getScaffoldRoleplayStore } from "./fantasyStoreSingleton";
import { siteConfig } from "@/config/siteConfig";

export type RefundReason = "refund" | "chargeback";

export type PaidOrderInput = {
  orderId: string;
  sessionId: string;
  externalRef: string;
  productId: string;
  amountCents: number | null;
  paidAt: string | null;
  turns: number;
};

export type PaidOrderResult =
  | { outcome: "granted"; turnsRemaining: number | null }
  | { outcome: "duplicate" }
  | { outcome: "already_revoked" };

export type RefundInput = {
  orderId: string;
  sessionId: string | null;
  externalRef: string | null;
  productId: string | null;
  reason: RefundReason;
};

export type RefundResult =
  | { outcome: "revoked"; turnsRevoked: number; turnsRemaining: number | null }
  | { outcome: "already_revoked" }
  | { outcome: "tombstoned" };

export type WebhookEventAction = "grant" | "revoke" | "ignore" | "ping";

export type TwoFansStore = {
  recordPaidOrder(input: PaidOrderInput): Promise<PaidOrderResult>;
  recordRefund(input: RefundInput): Promise<RefundResult>;
  /** True when the session has at least one paid, non-revoked order. */
  hasActiveUnlock(sessionId: string): Promise<boolean>;
  hasWebhookEvent(eventId: string): Promise<boolean>;
  /** Returns false when the event id was already recorded. */
  recordWebhookEvent(input: {
    eventId: string;
    eventType: string;
    orderId: string | null;
    action: WebhookEventAction;
  }): Promise<boolean>;
};

type OrderRow = {
  sessionId: string | null;
  status: "paid" | "refunded" | "charged_back";
  turnsGranted: number;
};

/** In-memory implementation; turns are applied to the supplied roleplay store. */
export function createMemoryTwoFansStore(
  roleplay: ReturnType<typeof createMemoryRoleplayStore>,
): TwoFansStore & { reset(): void } {
  const orders = new Map<string, OrderRow>();
  const events = new Map<string, WebhookEventAction>();
  return {
    reset() {
      orders.clear();
      events.clear();
    },
    async recordPaidOrder(input) {
      const existing = orders.get(input.orderId);
      if (existing) {
        return existing.status === "paid"
          ? { outcome: "duplicate" }
          : { outcome: "already_revoked" };
      }
      orders.set(input.orderId, {
        sessionId: input.sessionId,
        status: "paid",
        turnsGranted: input.turns,
      });
      await roleplay.grantTurns(input.sessionId, input.turns);
      // A paid unlock must not be overwritten by the free 3-turn tease grant.
      const state = await roleplay.lockSession(input.sessionId);
      state.teaseGranted = true;
      await roleplay.saveSession(state);
      return {
        outcome: "granted",
        turnsRemaining: state.roleplayTurnsRemaining,
      };
    },
    async recordRefund(input) {
      const status = input.reason === "chargeback" ? "charged_back" : "refunded";
      const existing = orders.get(input.orderId);
      if (!existing) {
        orders.set(input.orderId, {
          sessionId: input.sessionId,
          status,
          turnsGranted: 0,
        });
        return { outcome: "tombstoned" };
      }
      if (existing.status !== "paid") return { outcome: "already_revoked" };
      existing.status = status;
      let turnsRemaining: number | null = null;
      let turnsRevoked = 0;
      if (existing.sessionId) {
        const state = await roleplay.lockSession(existing.sessionId);
        turnsRevoked = Math.min(existing.turnsGranted, state.roleplayTurnsRemaining);
        state.roleplayTurnsRemaining -= turnsRevoked;
        await roleplay.saveSession(state);
        turnsRemaining = state.roleplayTurnsRemaining;
      }
      return { outcome: "revoked", turnsRevoked, turnsRemaining };
    },
    async hasActiveUnlock(sessionId) {
      return [...orders.values()].some(
        (o) => o.sessionId === sessionId && o.status === "paid",
      );
    },
    async hasWebhookEvent(eventId) {
      return events.has(eventId);
    },
    async recordWebhookEvent({ eventId, action }) {
      if (events.has(eventId)) return false;
      events.set(eventId, action);
      return true;
    },
  };
}

/** Neon implementation (pg Pool, one transaction per mutation). */
export function createPgTwoFansStore(pool: Pool): TwoFansStore {
  const sku = siteConfig.payments.twofans.sku;

  async function withTx<T>(fn: (c: import("pg").PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const out = await fn(client);
      await client.query("COMMIT");
      return out;
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // connection already broken
      }
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    async recordPaidOrder(input) {
      return withTx(async (c) => {
        const inserted = await c.query(
          `INSERT INTO twofans_orders
             (order_id, session_id, external_ref, product_id, amount_cents,
              status, turns_granted, paid_at, granted_at)
           VALUES ($1, $2, $3, $4, $5, 'paid', $6, $7, NOW())
           ON CONFLICT (order_id) DO NOTHING
           RETURNING order_id`,
          [
            input.orderId,
            input.sessionId,
            input.externalRef,
            input.productId,
            input.amountCents,
            input.turns,
            input.paidAt,
          ],
        );
        if (inserted.rowCount === 0) {
          const prev = await c.query<{ status: string }>(
            `SELECT status FROM twofans_orders WHERE order_id = $1`,
            [input.orderId],
          );
          return prev.rows[0]?.status === "paid"
            ? ({ outcome: "duplicate" } as const)
            : ({ outcome: "already_revoked" } as const);
        }

        await c.query(
          `INSERT INTO viewer_sessions
             (id, anonymous_key, roleplay_turns_remaining, tease_granted)
           VALUES ($1, $2, 0, TRUE)
           ON CONFLICT (id) DO NOTHING`,
          [input.sessionId, `anon_${input.sessionId}`],
        );
        const updated = await c.query<{ roleplay_turns_remaining: number }>(
          `UPDATE viewer_sessions
              SET roleplay_turns_remaining = roleplay_turns_remaining + $2,
                  tease_granted = TRUE
            WHERE id = $1
        RETURNING roleplay_turns_remaining`,
          [input.sessionId, input.turns],
        );
        await c.query(
          `INSERT INTO entitlements
             (session_id, product_sku, source, external_ref, requires_age_verified)
           VALUES ($1, $2, '2fans', $3, FALSE)
           ON CONFLICT (source, external_ref) DO NOTHING`,
          [input.sessionId, sku, input.orderId],
        );
        return {
          outcome: "granted",
          turnsRemaining: updated.rows[0]?.roleplay_turns_remaining ?? null,
        } as const;
      });
    },

    async recordRefund(input) {
      const status = input.reason === "chargeback" ? "charged_back" : "refunded";
      return withTx(async (c) => {
        const found = await c.query<{
          session_id: string | null;
          status: string;
          turns_granted: number;
        }>(
          `SELECT session_id, status, turns_granted
             FROM twofans_orders WHERE order_id = $1 FOR UPDATE`,
          [input.orderId],
        );
        const row = found.rows[0];
        if (!row) {
          // Refund arrived before (or without) the paid event: tombstone so a
          // late drop.paid for the same order can never grant access.
          const ins = await c.query(
            `INSERT INTO twofans_orders
               (order_id, session_id, external_ref, product_id, status,
                turns_granted, revoked_at, revoke_reason)
             VALUES ($1, $2, $3, $4, $5, 0, NOW(), $6)
             ON CONFLICT (order_id) DO NOTHING`,
            [
              input.orderId,
              input.sessionId,
              input.externalRef,
              input.productId,
              status,
              input.reason,
            ],
          );
          return ins.rowCount === 0
            ? ({ outcome: "already_revoked" } as const)
            : ({ outcome: "tombstoned" } as const);
        }
        if (row.status !== "paid") return { outcome: "already_revoked" } as const;

        await c.query(
          `UPDATE twofans_orders
              SET status = $2, revoked_at = NOW(), revoke_reason = $3,
                  updated_at = NOW()
            WHERE order_id = $1`,
          [input.orderId, status, input.reason],
        );
        let turnsRevoked = 0;
        let turnsRemaining: number | null = null;
        if (row.session_id) {
          const locked = await c.query<{ roleplay_turns_remaining: number }>(
            `SELECT roleplay_turns_remaining FROM viewer_sessions
              WHERE id = $1 FOR UPDATE`,
            [row.session_id],
          );
          const current = locked.rows[0]?.roleplay_turns_remaining ?? 0;
          turnsRevoked = Math.min(row.turns_granted, current);
          await c.query(
            `UPDATE viewer_sessions
                SET roleplay_turns_remaining = roleplay_turns_remaining - $2
              WHERE id = $1`,
            [row.session_id, turnsRevoked],
          );
          turnsRemaining = current - turnsRevoked;
        }
        await c.query(
          `UPDATE entitlements
              SET revoked_at = NOW(), revoke_reason = $2
            WHERE source = '2fans' AND external_ref = $1 AND revoked_at IS NULL`,
          [input.orderId, input.reason],
        );
        return { outcome: "revoked", turnsRevoked, turnsRemaining } as const;
      });
    },

    async hasActiveUnlock(sessionId) {
      const r = await pool.query(
        `SELECT 1 FROM twofans_orders
          WHERE session_id = $1 AND status = 'paid' LIMIT 1`,
        [sessionId],
      );
      return (r.rowCount ?? 0) > 0;
    },

    async hasWebhookEvent(eventId) {
      const r = await pool.query(
        `SELECT 1 FROM twofans_webhook_events WHERE event_id = $1`,
        [eventId],
      );
      return (r.rowCount ?? 0) > 0;
    },

    async recordWebhookEvent({ eventId, eventType, orderId, action }) {
      const r = await pool.query(
        `INSERT INTO twofans_webhook_events (event_id, event_type, order_id, action)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (event_id) DO NOTHING`,
        [eventId, eventType, orderId, action],
      );
      return (r.rowCount ?? 0) > 0;
    },
  };
}

const g = globalThis as unknown as {
  __ahTwoFansMemoryStore?: TwoFansStore & { reset(): void };
  __ahTwoFansPgStore?: TwoFansStore;
};

/**
 * Money path: Neon only in production (no silent memory fallback — a grant
 * that evaporates on the next cold start is worse than a 503 the buyer can
 * retry). Memory store only outside production for local dev.
 */
export function getTwoFansStore(): TwoFansStore | null {
  const pool = getPool();
  if (pool) {
    if (!g.__ahTwoFansPgStore) g.__ahTwoFansPgStore = createPgTwoFansStore(pool);
    return g.__ahTwoFansPgStore;
  }
  if (process.env.NODE_ENV === "production") return null;
  if (!g.__ahTwoFansMemoryStore) {
    g.__ahTwoFansMemoryStore = createMemoryTwoFansStore(getScaffoldRoleplayStore());
  }
  return g.__ahTwoFansMemoryStore;
}
