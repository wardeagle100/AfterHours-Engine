import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";
import pg from "pg";
import { createPgRoleplayStore } from "./pgStores";

const url = process.env.TEST_DATABASE_URL;

describe("pg roleplay store age verification", { skip: !url }, () => {
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const ids: string[] = [];
  after(async () => {
    await pool.query(`DELETE FROM viewer_sessions WHERE id = ANY($1::uuid[])`, [ids]);
    await pool.end();
  });

  it("treats legacy age_verified rows without a provider as unverified, and persists regulated + provider", async () => {
    // Soft-add AC-30 column so older TEST_DATABASE_URL schemas still pass.
    await pool.query(`
      ALTER TABLE viewer_sessions
        ADD COLUMN IF NOT EXISTS escalation_score INT NOT NULL DEFAULT 0
    `);
    const store = createPgRoleplayStore(pool);
    const id = randomUUID();
    ids.push(id);
    await store.lockSession(id);
    await pool.query(`UPDATE viewer_sessions SET age_verified = TRUE WHERE id = $1`, [id]);
    const legacy = await store.lockSession(id);
    assert.equal(legacy.ageVerified, false);

    legacy.regulated = true;
    legacy.geo = { country: "GB", region: null };
    await store.saveSession(legacy);
    const flagged = await store.lockSession(id);
    assert.equal(flagged.regulated, true);
    assert.equal(flagged.geo.country, "GB");

    flagged.ageVerified = true;
    flagged.ageVerificationProvider = "clickwrap";
    await store.saveSession(flagged);
    const verified = await store.lockSession(id);
    assert.equal(verified.ageVerified, true);
    assert.equal(verified.ageVerificationProvider, "clickwrap");
  });
});
