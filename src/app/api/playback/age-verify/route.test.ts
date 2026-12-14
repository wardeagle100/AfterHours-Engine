import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createViewerSession,
  getViewerSession,
  updateViewerSession,
} from "@/lib/viewerSessionStore";
import { getScaffoldRoleplayStore } from "@/lib/fantasyStoreSingleton";
import { ensureScaffoldRoleplayMeters } from "@/lib/scaffoldMeterSeed";
import { POST } from "./route";

function call(body: Record<string, unknown>) {
  return POST(
    new Request("http://localhost/api/playback/age-verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /api/playback/age-verify", () => {
  it("requires the 18+ clickwrap first", async () => {
    const s = createViewerSession({ regulated: true });
    const res = await call({ sessionId: s.sessionId });
    assert.equal(res.status, 403);
    assert.equal(getViewerSession(s.sessionId)!.ageVerified, false);
  });

  it("sets age_verified server-side after clickwrap and labels the provider", async () => {
    const s = createViewerSession({ regulated: true });
    updateViewerSession(s.sessionId, { ageClickwrap: true });
    const res = await call({ sessionId: s.sessionId });
    assert.equal(res.status, 200);
    const after = getViewerSession(s.sessionId)!;
    assert.equal(after.ageVerified, true);
    assert.equal(after.flags.age_verification_provider, "manual_stub");
    const rp = await getScaffoldRoleplayStore().lockSession(s.sessionId);
    assert.equal(rp.ageVerified, true);
  });

  it("404s an unknown session", async () => {
    const res = await call({ sessionId: "00000000-0000-4000-8000-000000000000" });
    assert.equal(res.status, 404);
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
