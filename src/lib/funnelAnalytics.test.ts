import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FUNNEL_EVENTS,
  isFunnelEventName,
  opaqueSessionKey,
  trackFunnelEventServer,
} from "./funnelAnalytics";
import { inWorldError, turnsLeftLabel } from "./inWorldCopy";
import {
  createMemoryRoleplayStore,
  ROLEPLAY_FREE_TEASE_TURNS,
  runRoleplayTurn,
} from "./roleplayEngine";
import { createMemoryCreditStore, grantCredits } from "./credits";

describe("funnel analytics", () => {
  it("locks the funnel event names", () => {
    assert.deepEqual([...FUNNEL_EVENTS], [
      "name_preview_played",
      "ep1_choice_clicked",
      "turn_3_paywall_hit",
      "checkout_initiated",
      "checkout_completed",
    ]);
    assert.equal(isFunnelEventName("ep1_choice_clicked"), true);
    assert.equal(isFunnelEventName("email_captured"), false);
  });

  it("opaquifies session ids (no raw PII-shaped payload)", () => {
    const key = opaqueSessionKey("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    assert.ok(key?.startsWith("s_"));
    assert.ok(!key?.includes("-"));
    assert.ok((key?.length ?? 0) < 40);
  });

  it("emits server events with opaque sessionKey", () => {
    const payload = trackFunnelEventServer("checkout_completed", {
      sessionKey: "11111111-2222-3333-4444-555555555555",
      sku: "room-412-ep1-crypto",
      rail: "nowpayments",
    });
    assert.equal(payload.event, "checkout_completed");
    assert.equal(payload.props.source, "server");
    assert.ok(payload.props.sessionKey?.startsWith("s_"));
  });
});

describe("in-world copy", () => {
  it("maps session_not_found to Elena locked her phone", () => {
    assert.match(inWorldError("session_not_found"), /Elena locked her phone/);
    assert.match(inWorldError("No roleplay turns remaining."), /Elena locked/);
  });

  it("labels remaining turns without developer jargon", () => {
    assert.match(turnsLeftLabel(0), /locked/i);
    assert.match(turnsLeftLabel(3), /3 free/);
    assert.equal(turnsLeftLabel(null).includes("Turns left"), false);
  });
});

describe("3-turn tease", () => {
  it("grants tease once and cliffhangers on turn 3", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "tease1",
      roleplayTurnsRemaining: 0,
      ageVerified: true,
      teaseGranted: false,
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "tease1", 20, "pack_purchase", "seed-t");

    const grant = await store.grantTeaseTurns(
      "tease1",
      ROLEPLAY_FREE_TEASE_TURNS,
    );
    assert.equal(grant.granted, true);
    assert.equal(grant.turnsRemaining, 3);

    const again = await store.grantTeaseTurns("tease1", 3);
    assert.equal(again.granted, false);
    assert.equal(again.turnsRemaining, 3);

    const llm = async () => "I lean in, rain on the glass.";
    for (let i = 0; i < 2; i++) {
      const mid = await runRoleplayTurn(
        store,
        credits,
        { sessionId: "tease1", message: `Turn ${i + 1} hello` },
        { llm },
      );
      assert.equal(mid.ok, true);
      if (mid.ok) assert.equal(mid.cliffhanger, null);
    }

    const last = await runRoleplayTurn(
      store,
      credits,
      { sessionId: "tease1", message: "Turn 3 — what are you hiding?" },
      { llm },
    );
    assert.equal(last.ok, true);
    if (last.ok) {
      assert.equal(last.turnsRemaining, 0);
      assert.ok(last.cliffhanger);
      assert.equal(last.cliffhanger?.unlockRequired, true);
      assert.match(last.assistantMessage.content, /Unlock Room 412/);
    }

    const blocked = await runRoleplayTurn(
      store,
      credits,
      { sessionId: "tease1", message: "Still there?" },
      { llm },
    );
    assert.equal(blocked.ok, false);
    if (!blocked.ok) {
      assert.equal(blocked.status, 402);
      assert.equal(blocked.teaseLocked, true);
    }
  });
});
