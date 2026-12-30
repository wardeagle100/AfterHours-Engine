/**
 * Stripe subscription/order ledger + webhook dedupe store.
 *
 * Neon (pg Pool) in production; memory store in local dev and unit tests.
 * Every mutation is idempotent on orderId / eventId.
 */

import type { Pool } from "pg";
import { getPool } from "./db";
import type { createMemoryRoleplayStore } from "./roleplayEngine";
import { getScaffoldRoleplayStore } from "./fantasyStoreSingleton";
import { siteConfig } from "@/config/siteConfig";

export type StripeRevokeReason = "refund" | "canceled";

export type PaidStripeInput = {
  /** Checkout Session ID (`cs_...`) or renewal Invoice ID (`in_...`). */
  orderId: string;
  sessionId: string;
  customerId: string | null;
  subscriptionId: string | null;
  amountCents: number | null;
  paidAt: string | null;
  turns: number;
};

export type PaidStripeResult =
  | { outcome: "granted"; turnsRemaining: number | null }
  | { outcome: "duplicate" }
  | { outcome: "already_revoked" };

export type StripeRevokeInput = {
  orderId?: string | null;
  subscriptionId?: string | null;
  sessionId?: string | null;
  reason: StripeRevokeReason;
};

export type StripeRevokeResult =
  | { outcome: "revoked"; turnsRevoked: number; turnsRemaining: number | null }
  | { outcome: "already_revoked" }
  | { outcome: "not_found" };

export type StripeWebhookAction = "grant" | "revoke" | "ignore" | "ping";

export type StripeStore = {
  recordPaidSubscription(input: PaidStripeInput): Promise<PaidStripeResult>;
  recordRevocation(input: StripeRevokeInput): Promise<StripeRevokeResult>;
  hasActiveUnlock(sessionId: string): Promise<boolean>;
  hasWebhookEvent(eventId: string): Promise<boolean>;
  recordWebhookEvent(input: {
    eventId: string;
    eventType: string;
    orderId: string | null;
    action: StripeWebhookAction;
  }): Promise<boolean>;
};

type MemoryStripeRow = {
  orderId: string;
  sessionId: string | null;
  subscriptionId: string | null;
  status: "paid" | "refunded" | "canceled";
  turnsGranted: number;
};

export function createMemoryStripeStore(
  roleplay: ReturnType<typeof createMemoryRoleplayStore>,
): StripeStore & { reset(): void } {
  const orders = new Map<string, MemoryStripeRow>();
  const events = new Map<string, StripeWebhookAction>();

  return {
    reset() {
      orders.clear();
      events.clear();
    },

    async recordPaidSubscription(input) {
      const existing = orders.get(input.orderId);
      if (existing) {
        return existing.status === "paid"
          ? { outcome: "duplicate" }
          : { outcome: "already_revoked" };
      }
      orders.set(input.orderId, {
        orderId: input.orderId,
        sessionId: input.sessionId,
        subscriptionId: input.subscriptionId,
        status: "paid",
        turnsGranted: input.turns,
      });
      await roleplay.grantTurns(input.sessionId, input.turns);
      const state = await roleplay.lockSession(input.sessionId);
      state.teaseGranted = true;
      await roleplay.saveSession(state);
      return {
        outcome: "granted",
        turnsRemaining: state.roleplayTurnsRemaining,
      };
    },

    async recordRevocation(input) {
      const status = input.reason === "refund" ? "refunded" : "canceled";
      const targets: MemoryStripeRow[] = [];
      if (input.orderId && orders.has(input.orderId)) {
        targets.push(orders.get(input.orderId)!);
      } else if (input.subscriptionId) {
        for (const row of orders.values()) {
          if (row.subscriptionId === input.subscriptionId) targets.push(row);
        }
      }
      if (targets.length === 0) return { outcome: "not_found" };

      const active = targets.filter((t) => t.status === "paid");
      if (active.length === 0) return { outcome: "already_revoked" };

      let totalRevoked = 0;
      let turnsRemaining: number | null = null;
      for (const row of active) {
        row.status = status;
        if (row.sessionId && input.reason === "refund") {
          const state = await roleplay.lockSession(row.sessionId);
          const revoke = Math.min(row.turnsGranted, state.roleplayTurnsRemaining);
          state.roleplayTurnsRemaining -= revoke;
          await roleplay.saveSession(state);
          totalRevoked += revoke;
          turnsRemaining = state.roleplayTurnsRemaining;
        }
      }
      return { outcome: "revoked", turnsRevoked: totalRevoked, turnsRemaining };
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

export function createPgStripeStore(pool: Pool): StripeStore {
  const sku = siteConfig.payments.stripe.sku;

  async function withTx<T>(
    fn: (c: import("pg").PoolClient) => Promise<T>,
  ): Promise<T> {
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
        /* connection closed */
      }
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    async recordPaidSubscription(input) {
      return withTx(async (c) => {
        const inserted = await c.query(
          `INSERT INTO stripe_orders
             (order_id, session_id, stripe_customer_id, stripe_subscription_id,
              amount_cents, status, turns_granted, paid_at, granted_at)
           VALUES ($1, $2, $3, $4, $5, 'paid', $6, $7, NOW())
           ON CONFLICT (order_id) DO NOTHING
           RETURNING order_id`,
          [
            input.orderId,
            input.sessionId,
            input.customerId,
            input.subscriptionId,
            input.amountCents,
            input.turns,
            input.paidAt,
          ],
        );
        if (inserted.rowCount === 0) {
          const prev = await c.query<{ status: string }>(
            `SELECT status FROM stripe_orders WHERE order_id = $1`,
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
           VALUES ($1, $2, 'stripe', $3, FALSE)
           ON CONFLICT (source, external_ref) DO NOTHING`,
          [input.sessionId, sku, input.orderId],
        );
        return {
          outcome: "granted",
          turnsRemaining: updated.rows[0]?.roleplay_turns_remaining ?? null,
        } as const;
      });
    },

    async recordRevocation(input) {
      const status = input.reason === "refund" ? "refunded" : "canceled";
      return withTx(async (c) => {
        const rows = input.orderId
          ? (
              await c.query<{
                order_id: string;
                session_id: string | null;
                status: string;
                turns_granted: number;
              }>(
                `SELECT order_id, session_id, status, turns_granted
                   FROM stripe_orders WHERE order_id = $1 FOR UPDATE`,
                [input.orderId],
              )
            ).rows
          : input.subscriptionId
            ? (
                await c.query<{
                  order_id: string;
                  session_id: string | null;
                  status: string;
                  turns_granted: number;
                }>(
                  `SELECT order_id, session_id, status, turns_granted
                     FROM stripe_orders WHERE stripe_subscription_id = $1 FOR UPDATE`,
                  [input.subscriptionId],
                )
              ).rows
            : [];

        if (rows.length === 0) return { outcome: "not_found" } as const;
        const active = rows.filter((r) => r.status === "paid");
        if (active.length === 0) return { outcome: "already_revoked" } as const;

        let totalRevoked = 0;
        let turnsRemaining: number | null = null;
        for (const row of active) {
          await c.query(
            `UPDATE stripe_orders
                SET status = $2, revoked_at = NOW(), revoke_reason = $3,
                    updated_at = NOW()
              WHERE order_id = $1`,
            [row.order_id, status, input.reason],
          );
          if (row.session_id && input.reason === "refund") {
            const locked = await c.query<{ roleplay_turns_remaining: number }>(
              `SELECT roleplay_turns_remaining FROM viewer_sessions
                WHERE id = $1 FOR UPDATE`,
              [row.session_id],
            );
            const current = locked.rows[0]?.roleplay_turns_remaining ?? 0;
            const revoke = Math.min(row.turns_granted, current);
            await c.query(
              `UPDATE viewer_sessions
                  SET roleplay_turns_remaining = roleplay_turns_remaining - $2
                WHERE id = $1`,
              [row.session_id, revoke],
            );
            totalRevoked += revoke;
            turnsRemaining = current - revoke;
          }
          await c.query(
            `UPDATE entitlements
                SET revoked_at = NOW(), revoke_reason = $2
              WHERE source = 'stripe' AND external_ref = $1 AND revoked_at IS NULL`,
            [row.order_id, input.reason],
          );
        }
        return {
          outcome: "revoked",
          turnsRevoked: totalRevoked,
          turnsRemaining,
        } as const;
      });
    },

    async hasActiveUnlock(sessionId) {
      const r = await pool.query(
        `SELECT 1 FROM stripe_orders
          WHERE session_id = $1 AND status = 'paid' LIMIT 1`,
        [sessionId],
      );
      return (r.rowCount ?? 0) > 0;
    },

    async hasWebhookEvent(eventId) {
      const r = await pool.query(
        `SELECT 1 FROM stripe_webhook_events WHERE event_id = $1`,
        [eventId],
      );
      return (r.rowCount ?? 0) > 0;
    },

    async recordWebhookEvent({ eventId, eventType, orderId, action }) {
      const r = await pool.query(
        `INSERT INTO stripe_webhook_events (event_id, event_type, order_id, action)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (event_id) DO NOTHING`,
        [eventId, eventType, orderId, action],
      );
      return (r.rowCount ?? 0) > 0;
    },
  };
}

const g = globalThis as unknown as {
  __ahStripeMemoryStore?: StripeStore & { reset(): void };
  __ahStripePgStore?: StripeStore;
};

export function getStripeStore(): StripeStore | null {
  const pool = getPool();
  if (pool) {
    if (!g.__ahStripePgStore) g.__ahStripePgStore = createPgStripeStore(pool);
    return g.__ahStripePgStore;
  }
  if (process.env.NODE_ENV === "production") return null;
  if (!g.__ahStripeMemoryStore) {
    g.__ahStripeMemoryStore = createMemoryStripeStore(
      getScaffoldRoleplayStore(),
    );
  }
  return g.__ahStripeMemoryStore;
}
