import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMemoryRoleplayStore, RoleplayAgeGateError } from "./roleplayEngine";
import { recordStoryHandoff } from "./roleplayHandoff";
import { getStoryHandoff } from "./phonePresence";

const SID = "923e4567-e89b-42d3-a456-426614174901";

describe("recordStoryHandoff", () => {
  it("writes Elena's incoming text as the first hotel_stranger message", async () => {
    const store = createMemoryRoleplayStore();
    const res = await recordStoryHandoff(store, SID, "took_key");
    assert.ok(res.ok);
    assert.equal(res.created, true);
    assert.equal(res.message.role, "assistant");
    assert.equal(res.message.persona, "hotel_stranger");
    assert.equal(res.message.content, getStoryHandoff("took_key")!.message);

    const thread = await store.listMessages(SID, { persona: "hotel_stranger" });
    assert.equal(thread.length, 1);
    assert.equal(thread[0]!.content, res.message.content);
  });

  it("is idempotent per session + choice", async () => {
    const store = createMemoryRoleplayStore();
    const first = await recordStoryHandoff(store, SID, "took_key");
    const second = await recordStoryHandoff(store, SID, "took_key");
    assert.ok(first.ok && second.ok);
    assert.equal(second.created, false);
    assert.equal(second.message.id, first.message.id);
    assert.equal((await store.listMessages(SID)).length, 1);
  });

  it("spends no turn and grants no tease", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: SID,
      roleplayTurnsRemaining: 0,
    });
    await recordStoryHandoff(store, SID, "took_key");
    const s = await store.lockSession(SID);
    assert.equal(s.roleplayTurnsRemaining, 0);
    assert.equal(s.teaseGranted, false);
  });

  it("rejects choices outside the whitelist and writes nothing", async () => {
    const store = createMemoryRoleplayStore();
    const res = await recordStoryHandoff(store, SID, "order_drink");
    assert.deepEqual(res, { ok: false, error: "invalid_choice" });
    assert.equal((await store.listMessages(SID)).length, 0);
  });

  it("enforces the regulated-geo age gate on the store", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: SID,
      regulated: true,
      ageVerified: false,
    });
    await assert.rejects(
      () => recordStoryHandoff(store, SID, "took_key"),
      RoleplayAgeGateError,
    );
    assert.equal((await store.listMessages(SID)).length, 0);
  });

  it("allows a verified regulated session", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: SID,
      regulated: true,
      ageVerified: true,
    });
    const res = await recordStoryHandoff(store, SID, "took_key");
    assert.ok(res.ok);
  });
});
