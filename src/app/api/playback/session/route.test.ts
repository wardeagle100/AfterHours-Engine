import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { clientMayWriteEntitlement } from "@/lib/entitlement";
import { createViewerSession, getViewerSession } from "@/lib/viewerSessionStore";
import { PATCH } from "./route";

const env = process.env as Record<string, string | undefined>;
const savedNodeEnv = env.NODE_ENV;

afterEach(() => {
  env.NODE_ENV = savedNodeEnv;
});

function patch(body: Record<string, unknown>) {
  return PATCH(
    new Request("http://localhost/api/playback/session", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

function newSession() {
  return createViewerSession({
    displayName: "Guest",
    phoneticKey: "guest",
    ttsSpelling: "Guest",
    entryNodeId: "bar_intro",
  });
}

describe("PATCH /api/playback/session entitlement self-grant", () => {
  it("is client-writable only outside production", () => {
    assert.equal(clientMayWriteEntitlement({ NODE_ENV: "production" }), false);
    assert.equal(clientMayWriteEntitlement({ NODE_ENV: "development" }), true);
    assert.equal(clientMayWriteEntitlement({ NODE_ENV: "test" }), true);
  });

  it("rejects hasEntitlement:true in production and leaves the session untouched", async () => {
    env.NODE_ENV = "production";
    const s = newSession();
    const res = await patch({
      sessionId: s.sessionId,
      hasEntitlement: true,
      ageClickwrap: true,
    });
    assert.equal(res.status, 403);
    assert.equal(((await res.json()) as { error: string }).error, "entitlement_not_client_writable");
    const after = getViewerSession(s.sessionId)!;
    assert.equal(after.hasEntitlement, false);
    assert.equal(after.ageClickwrap, false);
  });

  it("rejects hasEntitlement:false in production too (field is not client-writable)", async () => {
    env.NODE_ENV = "production";
    const s = newSession();
    const res = await patch({ sessionId: s.sessionId, hasEntitlement: false });
    assert.equal(res.status, 403);
  });

  it("still allows non-entitlement patches in production", async () => {
    env.NODE_ENV = "production";
    const s = newSession();
    const res = await patch({ sessionId: s.sessionId, ageClickwrap: true });
    assert.equal(res.status, 200);
    assert.equal(getViewerSession(s.sessionId)!.ageClickwrap, true);
    assert.equal(getViewerSession(s.sessionId)!.hasEntitlement, false);
  });

  it("rejects a client-supplied ageVerified in any environment", async () => {
    for (const nodeEnv of ["production", "development"]) {
      env.NODE_ENV = nodeEnv;
      const s = newSession();
      const res = await patch({
        sessionId: s.sessionId,
        ageClickwrap: true,
        ageVerified: true,
      });
      assert.equal(res.status, 403);
      assert.equal(
        ((await res.json()) as { error: string }).error,
        "age_verified_not_client_writable",
      );
      const after = getViewerSession(s.sessionId)!;
      assert.equal(after.ageVerified, false);
      assert.equal(after.ageClickwrap, false);
    }
  });

  it("keeps the local dev unlock stub working outside production", async () => {
    env.NODE_ENV = "development";
    const s = newSession();
    const res = await patch({ sessionId: s.sessionId, hasEntitlement: true });
    assert.equal(res.status, 200);
    assert.equal(getViewerSession(s.sessionId)!.hasEntitlement, true);
  });
});
