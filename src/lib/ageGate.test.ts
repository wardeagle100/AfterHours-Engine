import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { evaluateAgeGate } from "./ageGate";
import { createMemoryRoleplayStore } from "./roleplayEngine";
import { trustedGeoFromHeaders } from "./requestGeo";
import { readGeoFromHeaders } from "../middleware";
import { createViewerSession, resetViewerSessions } from "./viewerSessionStore";

const SID = "523e4567-e89b-42d3-a456-426614174333";
const h = (o: Record<string, string>) => new Headers(o);

describe("trusted request geo", () => {
  it("ignores client-sendable cf-ipcountry", () => {
    const g = trustedGeoFromHeaders(h({ "cf-ipcountry": "US", "x-vercel-ip-country": "GB" }));
    assert.equal(g.regulated, true);
    assert.equal(trustedGeoFromHeaders(h({ "cf-ipcountry": "GB" })).regulated, false);
  });

  it("covers GB and regulated US states, not others", () => {
    assert.equal(trustedGeoFromHeaders(h({ "x-ah-country": "GB" })).regulated, true);
    assert.equal(
      trustedGeoFromHeaders(h({ "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "TX" })).regulated,
      true,
    );
    assert.equal(
      trustedGeoFromHeaders(h({ "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "CA" })).regulated,
      false,
    );
  });

  it("middleware geo prefers Vercel headers and ignores cf-* on Vercel", () => {
    const env = process.env as Record<string, string | undefined>;
    const saved = { v: env.VERCEL, t: env.TRUST_CF_GEO };
    env.VERCEL = "1";
    delete env.TRUST_CF_GEO;
    try {
      assert.equal(readGeoFromHeaders(h({ "cf-ipcountry": "US", "x-vercel-ip-country": "GB" })).regulated, true);
      assert.equal(readGeoFromHeaders(h({ "cf-ipcountry": "XX" })).country, null);
    } finally {
      if (saved.v === undefined) delete env.VERCEL; else env.VERCEL = saved.v;
      if (saved.t === undefined) delete env.TRUST_CF_GEO; else env.TRUST_CF_GEO = saved.t;
    }
  });
});

describe("evaluateAgeGate (regulated geo hard lock)", () => {
  let store: ReturnType<typeof createMemoryRoleplayStore>;
  beforeEach(() => {
    resetViewerSessions();
    store = createMemoryRoleplayStore();
  });

  it("blocks a GB visitor until age verified, even when the store row says unregulated", async () => {
    const row = await store.lockSession(SID);
    assert.equal(row.regulated, false);
    const gate = await evaluateAgeGate(h({ "x-vercel-ip-country": "GB" }), SID, store);
    assert.deepEqual(gate, { allowed: false, regulated: true });
  });

  it("persists the regulated flag so the lock is sticky when geo later reads clean", async () => {
    await evaluateAgeGate(h({ "x-ah-country": "US", "x-ah-region": "TX" }), SID, store);
    assert.equal((await store.lockSession(SID)).regulated, true);
    const later = await evaluateAgeGate(h({ "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "CA" }), SID, store);
    assert.equal(later.allowed, false);
  });

  it("allows once verified on the store row", async () => {
    const row = await store.lockSession(SID);
    row.ageVerified = true;
    await store.saveSession(row);
    const gate = await evaluateAgeGate(h({ "x-vercel-ip-country": "GB" }), SID, store);
    assert.equal(gate.allowed, true);
  });

  it("honours a viewer session flagged regulated at creation", async () => {
    const v = createViewerSession({ regulated: true });
    const gate = await evaluateAgeGate(h({}), v.sessionId, store);
    assert.deepEqual(gate, { allowed: false, regulated: true });
  });

  it("does not gate unregulated visitors", async () => {
    const gate = await evaluateAgeGate(h({ "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "CA" }), SID, store);
    assert.deepEqual(gate, { allowed: true, regulated: false });
  });
});
