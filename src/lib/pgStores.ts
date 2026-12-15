/**
 * Durable Neon CreditStore + RoleplayStore (SELECT … FOR UPDATE).
 * Only used when DATABASE_URL is reachable — never required for scaffold.
 */

import type { Pool, PoolClient } from "pg";
import type {
  CreditLedgerEntry,
  CreditStore,
  CreditWallet,
} from "./credits";
import type {
  RoleplayMessage,
  RoleplayPersona,
  RoleplaySessionState,
  RoleplayStore,
} from "./roleplayEngine";
import { isRoleplayPersona } from "./roleplayEngine";
import type { GeoContext } from "@/config/compliance";

async function withClient<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export function createPgCreditStore(pool: Pool): CreditStore {
  return {
    async lockWallet(sessionId) {
      return withClient(pool, async (client) => {
        await client.query("BEGIN");
        try {
          const existing = await client.query<{
            session_id: string;
            balance_credits: number;
            updated_at: Date;
          }>(
            `SELECT session_id::text, balance_credits, updated_at
             FROM credit_wallets
             WHERE session_id = $1::uuid
             FOR UPDATE`,
            [sessionId],
          );
          if (existing.rows[0]) {
            await client.query("COMMIT");
            const row = existing.rows[0];
            return {
              sessionId: row.session_id,
              balanceCredits: row.balance_credits,
              updatedAt: row.updated_at,
            };
          }
          await client.query(
            `INSERT INTO credit_wallets (session_id, balance_credits, updated_at)
             VALUES ($1::uuid, 0, NOW())
             ON CONFLICT (session_id) DO NOTHING`,
            [sessionId],
          );
          const again = await client.query<{
            session_id: string;
            balance_credits: number;
            updated_at: Date;
          }>(
            `SELECT session_id::text, balance_credits, updated_at
             FROM credit_wallets
             WHERE session_id = $1::uuid
             FOR UPDATE`,
            [sessionId],
          );
          await client.query("COMMIT");
          const row = again.rows[0]!;
          return {
            sessionId: row.session_id,
            balanceCredits: row.balance_credits,
            updatedAt: row.updated_at,
          };
        } catch (err) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw err;
        }
      });
    },

    async saveWallet(wallet: CreditWallet) {
      await pool.query(
        `INSERT INTO credit_wallets (session_id, balance_credits, updated_at)
         VALUES ($1::uuid, $2, NOW())
         ON CONFLICT (session_id) DO UPDATE
         SET balance_credits = EXCLUDED.balance_credits,
             updated_at = NOW()`,
        [wallet.sessionId, wallet.balanceCredits],
      );
    },

    async findLedgerByReference(referenceKey) {
      const res = await pool.query<{
        id: string;
        session_id: string;
        delta_credits: number;
        reason: string;
        reference_key: string;
        created_at: Date;
      }>(
        `SELECT id::text, session_id::text, delta_credits, reason, reference_key, created_at
         FROM credit_ledger
         WHERE reference_key = $1
         LIMIT 1`,
        [referenceKey],
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        sessionId: row.session_id,
        deltaCredits: row.delta_credits,
        reason: row.reason,
        referenceKey: row.reference_key,
        createdAt: row.created_at,
      } satisfies CreditLedgerEntry;
    },

    async insertLedger(entry) {
      await pool.query(
        `INSERT INTO credit_ledger (id, session_id, delta_credits, reason, reference_key, created_at)
         VALUES (COALESCE($1::uuid, gen_random_uuid()), $2::uuid, $3, $4, $5, $6)`,
        [
          entry.id.match(
            /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
          )
            ? entry.id
            : null,
          entry.sessionId,
          entry.deltaCredits,
          entry.reason,
          entry.referenceKey,
          entry.createdAt,
        ],
      );
    },
  };
}

function rowToSession(row: {
  session_id: string;
  active_persona: string | null;
  memory_summary: string | null;
  roleplay_turns_remaining: number;
  regulated: boolean;
  age_verified: boolean;
  age_verification_provider: string | null;
  geo_country: string | null;
  geo_region: string | null;
  tease_granted: boolean | null;
  escalation_score?: number | null;
}): RoleplaySessionState & { teaseGranted: boolean } {
  const persona =
    row.active_persona && isRoleplayPersona(row.active_persona)
      ? row.active_persona
      : null;
  const geo: GeoContext = {
    country: row.geo_country,
    region: row.geo_region,
  };
  return {
    sessionId: row.session_id,
    activePersona: persona,
    memorySummary: row.memory_summary,
    roleplayTurnsRemaining: row.roleplay_turns_remaining,
    regulated: row.regulated,
    // Rows auto-seeded before server-side verification have no provider.
    ageVerified: row.age_verified && row.age_verification_provider !== null,
    ageVerificationProvider: row.age_verification_provider,
    geo,
    teaseGranted: Boolean(row.tease_granted),
    escalationScore:
      typeof row.escalation_score === "number" && Number.isFinite(row.escalation_score)
        ? Math.max(0, Math.floor(row.escalation_score))
        : 0,
  };
}

export function createPgRoleplayStore(pool: Pool): RoleplayStore & {
  grantTeaseTurns(sessionId: string, turns: number): Promise<{
    granted: boolean;
    turnsRemaining: number;
  }>;
} {
  return {
    async lockSession(sessionId) {
      return withClient(pool, async (client) => {
        await client.query("BEGIN");
        try {
          const res = await client.query({
            text: `SELECT id::text AS session_id,
                          active_persona,
                          memory_summary,
                          roleplay_turns_remaining,
                          regulated,
                          age_verified,
                          age_verification_provider,
                          geo_country,
                          geo_region,
                          COALESCE(tease_granted, FALSE) AS tease_granted,
                          COALESCE(escalation_score, 0) AS escalation_score
                   FROM viewer_sessions
                   WHERE id = $1::uuid
                   FOR UPDATE`,
            values: [sessionId],
          });
          if (!res.rows[0]) {
            // Soft-create scaffold row so Production isolate mismatch doesn't 500.
            await client.query(
              `INSERT INTO viewer_sessions (id, anonymous_key, roleplay_turns_remaining, tease_granted)
               VALUES ($1::uuid, $2, 0, FALSE)
               ON CONFLICT (id) DO NOTHING`,
              [sessionId, `anon_${sessionId}`],
            );
            const again = await client.query({
              text: `SELECT id::text AS session_id,
                            active_persona,
                            memory_summary,
                            roleplay_turns_remaining,
                            regulated,
                            age_verified,
                            age_verification_provider,
                            geo_country,
                            geo_region,
                            COALESCE(tease_granted, FALSE) AS tease_granted,
                            COALESCE(escalation_score, 0) AS escalation_score
                     FROM viewer_sessions
                     WHERE id = $1::uuid
                     FOR UPDATE`,
              values: [sessionId],
            });
            await client.query("COMMIT");
            return rowToSession(again.rows[0]!);
          }
          await client.query("COMMIT");
          return rowToSession(res.rows[0]!);
        } catch (err) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw err;
        }
      });
    },

    async saveSession(state) {
      await pool.query(
        `UPDATE viewer_sessions
         SET active_persona = $2,
             memory_summary = $3,
             roleplay_turns_remaining = $4,
             age_verified = $5,
             regulated = $6,
             geo_country = $7,
             geo_region = $8,
             tease_granted = COALESCE($9, tease_granted),
             age_verification_provider = COALESCE($10, age_verification_provider),
             escalation_score = $11
         WHERE id = $1::uuid`,
        [
          state.sessionId,
          state.activePersona,
          state.memorySummary,
          state.roleplayTurnsRemaining,
          state.ageVerified,
          state.regulated,
          state.geo.country,
          state.geo.region,
          "teaseGranted" in state
            ? Boolean((state as { teaseGranted?: boolean }).teaseGranted)
            : null,
          state.ageVerificationProvider ?? null,
          typeof state.escalationScore === "number" && Number.isFinite(state.escalationScore)
            ? Math.max(0, Math.floor(state.escalationScore))
            : 0,
        ],
      );
    },

    async insertMessage(msg) {
      const res = await pool.query<{
        id: string;
        created_at: Date;
      }>(
        `INSERT INTO roleplay_messages (
           id, session_id, persona, role, content,
           voice_note_job_id, voice_note_cdn_path, voice_note_status,
           credit_reference_key, created_at
         ) VALUES (
           COALESCE($1::uuid, gen_random_uuid()), $2::uuid, $3, $4, $5,
           $6, $7, $8, $9, $10
         )
         RETURNING id::text, created_at`,
        [
          isUuid(msg.id) ? msg.id : null,
          msg.sessionId,
          msg.persona,
          msg.role,
          msg.content,
          msg.voiceNoteJobId,
          msg.voiceNoteCdnPath,
          msg.voiceNoteStatus,
          msg.creditReferenceKey,
          msg.createdAt,
        ],
      );
      return { ...msg, id: res.rows[0]!.id, createdAt: res.rows[0]!.created_at };
    },

    async listMessages(sessionId, opts) {
      const limit = opts?.limit ?? 50;
      const params: unknown[] = [sessionId, limit];
      let personaClause = "";
      if (opts?.persona) {
        personaClause = "AND persona = $3";
        params.push(opts.persona);
      }
      const res = await pool.query(
        `SELECT id::text, session_id::text, persona, role, content,
                voice_note_job_id, voice_note_cdn_path, voice_note_status,
                credit_reference_key, created_at
         FROM roleplay_messages
         WHERE session_id = $1::uuid ${personaClause}
         ORDER BY created_at ASC
         LIMIT $2`,
        params,
      );
      return res.rows.map(mapMessage);
    },

    async updateMessage(id, patch) {
      const cur = await this.getMessage(id);
      if (!cur) throw new Error(`roleplay message not found: ${id}`);
      const next = { ...cur, ...patch };
      await pool.query(
        `UPDATE roleplay_messages
         SET content = $2,
             voice_note_job_id = $3,
             voice_note_cdn_path = $4,
             voice_note_status = $5,
             credit_reference_key = $6
         WHERE id = $1::uuid`,
        [
          id,
          next.content,
          next.voiceNoteJobId,
          next.voiceNoteCdnPath,
          next.voiceNoteStatus,
          next.creditReferenceKey,
        ],
      );
      return next;
    },

    async getMessage(id) {
      const res = await pool.query(
        `SELECT id::text, session_id::text, persona, role, content,
                voice_note_job_id, voice_note_cdn_path, voice_note_status,
                credit_reference_key, created_at
         FROM roleplay_messages
         WHERE id = $1::uuid
         LIMIT 1`,
        [id],
      );
      return res.rows[0] ? mapMessage(res.rows[0]) : null;
    },

    async grantTeaseTurns(sessionId, turns) {
      return withClient(pool, async (client) => {
        await client.query("BEGIN");
        try {
          const res = await client.query<{
            roleplay_turns_remaining: number;
            tease_granted: boolean;
          }>(
            `SELECT roleplay_turns_remaining, COALESCE(tease_granted, FALSE) AS tease_granted
             FROM viewer_sessions
             WHERE id = $1::uuid
             FOR UPDATE`,
            [sessionId],
          );
          const row = res.rows[0];
          if (!row) {
            await client.query("ROLLBACK");
            return { granted: false, turnsRemaining: 0 };
          }
          if (row.tease_granted) {
            await client.query("COMMIT");
            return {
              granted: false,
              turnsRemaining: row.roleplay_turns_remaining,
            };
          }
          await client.query(
            `UPDATE viewer_sessions
             SET tease_granted = TRUE,
                 roleplay_turns_remaining = $2
             WHERE id = $1::uuid`,
            [sessionId, turns],
          );
          await client.query("COMMIT");
          return { granted: true, turnsRemaining: turns };
        } catch (err) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw err;
        }
      });
    },
  };
}

function mapMessage(row: Record<string, unknown>): RoleplayMessage {
  const persona = String(row.persona);
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    persona: (isRoleplayPersona(persona) ? persona : "hotel_stranger") as RoleplayPersona,
    role: row.role as RoleplayMessage["role"],
    content: String(row.content),
    voiceNoteJobId: (row.voice_note_job_id as string | null) ?? null,
    voiceNoteCdnPath: (row.voice_note_cdn_path as string | null) ?? null,
    voiceNoteStatus:
      (row.voice_note_status as RoleplayMessage["voiceNoteStatus"]) ?? null,
    creditReferenceKey: (row.credit_reference_key as string | null) ?? null,
    createdAt: new Date(row.created_at as string | Date),
  };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

/** Persist funnel event when Neon is up — never throws to callers. */
export async function insertFunnelEvent(
  pool: Pool,
  row: {
    eventName: string;
    sessionKey?: string | null;
    choiceId?: string | null;
    sku?: string | null;
    rail?: string | null;
    source?: string | null;
    meta?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO funnel_events (event_name, session_key, choice_id, sku, rail, source, meta)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        row.eventName,
        row.sessionKey ?? null,
        row.choiceId ?? null,
        row.sku ?? null,
        row.rail ?? null,
        row.source ?? null,
        JSON.stringify(row.meta ?? {}),
      ],
    );
  } catch (err) {
    console.error("[funnel] neon insert skipped", err);
  }
}
