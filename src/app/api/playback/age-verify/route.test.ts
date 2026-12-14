import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  createViewerSession,
  getViewerSession,
  resetViewerSessions,
} from "@/lib/viewerSessionStore";
import { getScaffoldRoleplayStore } from "@/lib/fantasyStoreSingleton";
import { ensureScaffoldRoleplayMeters } from "@/lib/scaffoldMeterSeed";
import { evaluateAgeGate } from "@/lib/ageGate";
import { GET as episodeGet } from "../episode/route";
import { POST as choicePost } from "../choice/route";
import { POST } from "./route";

const REGULATED_GEOS: Array<Record<string, string>> = [
  { "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "AL" },
  { "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "VA" },
  { "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "TX" },
  { "x-vercel-ip-country": "GB" },
];

function call(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/playback/age-verify", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

let savedIdv: string | undefined;
beforeEach(() => {
  resetViewerSessions();
  savedIdv = process.env.REQUIRE_THIRD_PARTY_IDV;
  delete process.env.REQUIRE_THIRD_PARTY_IDV;
});
afterEach(() => {
  if (savedIdv === undefined) delete process.env.REQUIRE_THIRD_PARTY_IDV;
  else process.env.REQUIRE_THIRD_PARTY_IDV = savedIdv;
});

describe("POST /api/playback/age-verify (18+ clickwrap)", () => {
  it("rejects a call that is not an explicit attestation", async () => {
    const s = createViewerSession({ regulated: true });
    const res = await call({ sessionId: s.sessionId });
    assert.equal(res.status, 403);
    assert.equal(getViewerSession(s.sessionId)!.ageVerified, false);
  });

  for (const geo of REGULATED_GEOS) {
    const label = `${geo["x-vercel-ip-country"]}-${geo["x-vercel-ip-country-region"] ?? ""}`;
    it(`succeeds in one call for a regulated visitor (${label}) and unblocks the age gate`, async () => {
      const s = createViewerSession({ regulated: true });
      const before = await evaluateAgeGate(new Headers(geo), s.sessionId);
      assert.equal(before.allowed, false);

      const res = await call({ sessionId: s.sessionId, attested: true }, geo);
      assert.equal(res.status, 200);
      const body = (await res.json()) as { ageVerified: boolean; provider: string };
      assert.equal(body.ageVerified, true);
      assert.equal(body.provider, "clickwrap");

      const after = getViewerSession(s.sessionId)!;
      assert.equal(after.ageClickwrap, true);
      assert.equal(after.ageVerified, true);
      assert.equal(after.flags.age_verification_provider, "clickwrap");
      const rp = await getScaffoldRoleplayStore().lockSession(s.sessionId);
      assert.equal(rp.ageVerified, true);
      assert.equal(rp.ageVerificationProvider, "clickwrap");
      assert.equal((await evaluateAgeGate(new Headers(geo), s.sessionId)).allowed, true);
    });
  }

  it("a regulated visitor advances past 'Open the door' after one clickwrap call", async () => {
    const geo = REGULATED_GEOS[0]!;
    const s = createViewerSession({ regulated: true });
    updateEntitlement(s.sessionId);
    const choose = () =>
      choicePost(
        new Request("http://localhost/api/playback/choice", {
          method: "POST",
          headers: { "content-type": "application/json", ...geo },
          body: JSON.stringify({
            sessionId: s.sessionId,
            slug: "room-412-ep-1",
            choiceId: "to_room",
            fromNodeId: "elevator_fast",
          }),
        }),
      );
    const blocked = await choose();
    assert.equal(blocked.status, 403);
    await call({ sessionId: s.sessionId, attested: true }, geo);
    const next = await choose();
    // Past the age gates; only the $7.99 paywall (402) may remain for explicit nodes.
    assert.notEqual(next.status, 403);
  });

  it("works when the session is unknown to this instance (restored from trusted geo)", async () => {
    const id = "923e4567-e89b-42d3-a456-426614174999";
    const geo = REGULATED_GEOS[1]!;
    const res = await call({ sessionId: id, attested: true }, geo);
    assert.equal(res.status, 200);
    const ep = await episodeGet(
      new Request(`http://localhost/api/playback/episode?sessionId=${id}&nodeId=bar_intro`, {
        headers: geo,
      }),
    );
    assert.equal(ep.status, 200);
    const body = (await ep.json()) as { session: { ageClickwrap: boolean; ageVerified: boolean } };
    assert.equal(body.session.ageClickwrap, true);
    assert.equal(body.session.ageVerified, true);
  });

  it("404s a malformed session id", async () => {
    const res = await call({ sessionId: "nope", attested: true });
    assert.equal(res.status, 404);
  });

  it("non-regulated visitors are verified too", async () => {
    const s = createViewerSession({});
    const res = await call(
      { sessionId: s.sessionId, attested: true },
      { "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "CA" },
    );
    assert.equal(res.status, 200);
    assert.equal(getViewerSession(s.sessionId)!.ageVerified, true);
  });

  it("REQUIRE_THIRD_PARTY_IDV=true: clickwrap does NOT satisfy a regulated session", async () => {
    process.env.REQUIRE_THIRD_PARTY_IDV = "true";
    const geo = REGULATED_GEOS[0]!;
    const s = createViewerSession({ regulated: true });
    const res = await call({ sessionId: s.sessionId, attested: true }, geo);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ageVerified: boolean; requiresThirdParty: boolean };
    assert.equal(body.ageVerified, false);
    assert.equal(body.requiresThirdParty, true);
    assert.equal(getViewerSession(s.sessionId)!.ageVerified, false);
    assert.equal((await evaluateAgeGate(new Headers(geo), s.sessionId)).allowed, false);
  });

  it("REQUIRE_THIRD_PARTY_IDV=true: non-regulated visitors still pass on the clickwrap", async () => {
    process.env.REQUIRE_THIRD_PARTY_IDV = "true";
    const s = createViewerSession({});
    const res = await call(
      { sessionId: s.sessionId, attested: true },
      { "x-vercel-ip-country": "US", "x-vercel-ip-country-region": "CA" },
    );
    assert.equal(((await res.json()) as { ageVerified: boolean }).ageVerified, true);
  });

  it("REQUIRE_THIRD_PARTY_IDV=true revokes earlier self-attested verification for regulated sessions", async () => {
    const geo = REGULATED_GEOS[0]!;
    const s = createViewerSession({ regulated: true });
    await call({ sessionId: s.sessionId, attested: true }, geo);
    assert.equal((await evaluateAgeGate(new Headers(geo), s.sessionId)).allowed, true);
    process.env.REQUIRE_THIRD_PARTY_IDV = "true";
    assert.equal((await evaluateAgeGate(new Headers(geo), s.sessionId)).allowed, false);
  });

  it("scaffold meter seed never auto-verifies a regulated session", async () => {
    const s = createViewerSession({ regulated: true });
    const store = getScaffoldRoleplayStore();
    const locked = await store.lockSession(s.sessionId);
    locked.regulated = true;
    await store.saveSession(locked);
    await ensureScaffoldRoleplayMeters(store, s.sessionId);
    assert.equal((await store.lockSession(s.sessionId)).ageVerified, false);
  });
});

function updateEntitlement(sessionId: string) {
  // Unlock only the paywall step so the test isolates the age gates.
  return import("@/lib/viewerSessionStore").then((m) =>
    m.updateViewerSession(sessionId, { hasEntitlement: true }),
  );
}
