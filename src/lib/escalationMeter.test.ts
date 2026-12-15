import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyEscalationPoints,
  ESCALATION_POINTS,
  ESCALATION_THRESHOLDS,
  fantasyCreditCost,
  isPersonaUnlocked,
  PersonaLockedError,
  progressWithinStage,
  stageFromScore,
  toPublicEscalation,
} from "./escalationMeter";
import {
  createMemoryRoleplayStore,
  runRoleplayTurn,
  setRoleplayPersona,
} from "./roleplayEngine";
import { createMemoryCreditStore, grantCredits } from "./credits";
import { recordStoryHandoff } from "./roleplayHandoff";

describe("escalationMeter pure helpers", () => {
  it("maps scores to Stranger → Intimate → Room 412 Key", () => {
    assert.equal(stageFromScore(0), "stranger");
    assert.equal(stageFromScore(2), "stranger");
    assert.equal(stageFromScore(ESCALATION_THRESHOLDS.intimate), "intimate");
    assert.equal(stageFromScore(5), "intimate");
    assert.equal(
      stageFromScore(ESCALATION_THRESHOLDS.room_412_key),
      "room_412_key",
    );
  });

  it("unlocks Forbidden ex at Intimate and Executive suite at Key", () => {
    assert.equal(isPersonaUnlocked("hotel_stranger", 0), true);
    assert.equal(isPersonaUnlocked("forbidden_ex", 0), false);
    assert.equal(isPersonaUnlocked("executive_suite", 0), false);

    assert.equal(isPersonaUnlocked("forbidden_ex", 3), true);
    assert.equal(isPersonaUnlocked("executive_suite", 3), false);

    assert.equal(isPersonaUnlocked("executive_suite", 6), true);
  });

  it("applies 25% fantasy credit discount only at Room 412 Key", () => {
    assert.equal(fantasyCreditCost("storyboard", "stranger"), 2);
    assert.equal(fantasyCreditCost("animate", "intimate"), 8);
    assert.equal(fantasyCreditCost("storyboard", "room_412_key"), 1);
    assert.equal(fantasyCreditCost("animate", "room_412_key"), 6);
  });

  it("tracks progress fill and stage changes", () => {
    const mid = progressWithinStage(1);
    assert.equal(mid.stage, "stranger");
    assert.ok(mid.fill > 0 && mid.fill < 1);
    assert.equal(mid.pointsToNext, 2);

    const bump = applyEscalationPoints(2, ESCALATION_POINTS.roleplayTurn);
    assert.equal(bump.score, 3);
    assert.equal(bump.stage, "intimate");
    assert.equal(bump.stageChanged, true);

    const pub = toPublicEscalation(6);
    assert.equal(pub.fantasyDiscount, true);
    assert.deepEqual(pub.unlockedPersonas, [
      "hotel_stranger",
      "forbidden_ex",
      "executive_suite",
    ]);
  });
});

describe("persona gate + score on turns/handoff", () => {
  it("blocks Forbidden ex / Executive suite until milestones", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "esc1",
      roleplayTurnsRemaining: 5,
      ageVerified: true,
      escalationScore: 0,
    });

    await assert.rejects(
      () => setRoleplayPersona(store, "esc1", "forbidden_ex"),
      (err: unknown) =>
        err instanceof PersonaLockedError && err.persona === "forbidden_ex",
    );

    const s = await store.lockSession("esc1");
    s.escalationScore = 3;
    await store.saveSession(s);

    const intimate = await setRoleplayPersona(store, "esc1", "forbidden_ex");
    assert.equal(intimate.activePersona, "forbidden_ex");

    await assert.rejects(
      () => setRoleplayPersona(store, "esc1", "executive_suite"),
      (err: unknown) =>
        err instanceof PersonaLockedError && err.persona === "executive_suite",
    );
  });

  it("awards a point on a successful Phone turn", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "esc2",
      roleplayTurnsRemaining: 3,
      ageVerified: true,
      teaseGranted: true,
      escalationScore: 0,
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "esc2", 10, "pack_purchase", "seed-esc2");

    const result = await runRoleplayTurn(
      store,
      credits,
      { sessionId: "esc2", message: "Buy me a drink." },
      {
        chargeCredits: false,
        llm: async () => "The rain softens. Come closer.",
      },
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.escalation?.score, 1);
      assert.equal(result.escalation?.stage, "stranger");
    }
    assert.equal(store.getState("esc2")!.escalationScore, 1);
  });

  it("awards handoff points once for Take the key", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "esc3",
      roleplayTurnsRemaining: 3,
      ageVerified: true,
      escalationScore: 0,
    });

    const first = await recordStoryHandoff(store, "esc3", "took_key");
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.escalation?.score, ESCALATION_POINTS.storyHandoff);
    }
    assert.equal(
      store.getState("esc3")!.escalationScore,
      ESCALATION_POINTS.storyHandoff,
    );

    const again = await recordStoryHandoff(store, "esc3", "took_key");
    assert.equal(again.ok, true);
    if (again.ok) {
      assert.equal(again.created, false);
      assert.equal(again.escalation?.score, ESCALATION_POINTS.storyHandoff);
    }
    assert.equal(
      store.getState("esc3")!.escalationScore,
      ESCALATION_POINTS.storyHandoff,
    );
  });
});
