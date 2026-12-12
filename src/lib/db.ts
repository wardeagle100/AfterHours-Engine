/**
 * Optional Postgres pool (Neon). Prefer DATABASE_URL.
 * Scaffold path must not brick Production when unset or unreachable.
 */

import pg from "pg";

const globalForDb = globalThis as unknown as {
  __ahPgPool?: pg.Pool | null;
  __ahPgPoolFailed?: boolean;
};

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

/**
 * Returns a shared Pool when DATABASE_URL is set, else null.
 * Never throws on missing URL — callers fall back to memory stores.
 */
export function getPool(): pg.Pool | null {
  if (!hasDatabaseUrl()) return null;
  if (globalForDb.__ahPgPoolFailed) return null;
  if (!globalForDb.__ahPgPool) {
    try {
      globalForDb.__ahPgPool = new pg.Pool({
        connectionString: process.env.DATABASE_URL,
        max: 4,
        idleTimeoutMillis: 10_000,
        connectionTimeoutMillis: 5_000,
      });
      globalForDb.__ahPgPool.on("error", (err) => {
        console.error("[db] pool error", err.message);
      });
    } catch (err) {
      console.error("[db] pool init failed; using scaffold memory", err);
      globalForDb.__ahPgPoolFailed = true;
      return null;
    }
  }
  return globalForDb.__ahPgPool;
}

/** Soft probe — false on any failure (do not brick request path). */
export async function canUseNeon(): Promise<boolean> {
  const pool = getPool();
  if (!pool) return false;
  try {
    await pool.query("SELECT 1");
    return true;
  } catch (err) {
    console.error("[db] neon probe failed; scaffold fallback", err);
    return false;
  }
}
