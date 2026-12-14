import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import {
  createMemoryCreditStore,
  grantCredits,
  CREDIT_COSTS,
} from "./credits";
import {
  AI_DISCLOSURE,
  compressMemorySummary,
  createMemoryRoleplayStore,
  distillRoleplayToFantasyPrompt,
  handleRoleplayVoiceWebhook,
  preScreenRoleplayMessage,
  ROLEPLAY_PERSONAS,
  runRoleplayTurn,
  setRoleplayPersona,
} from "./roleplayEngine";
import {
  buildRunpodWebhookUrl,
  signRunpodWebhook,
  verifyRunpodWebhookSig,
} from "./runpodWebhook";
import { startFantasyStoryboard } from "./fantasyPipeline";
import { createMemoryFantasyJobStore } from "./fantasyJobs";
import type { StoryboardDecision } from "./fantasyDirector";

const SECRET = "runpod_roleplay_test_secret";

describe("ROLEPLAY_PERSONAS", () => {
  it("locks three personas", () => {
    assert.deepEqual([...ROLEPLAY_PERSONAS], [
      "hotel_stranger",
      "executive_suite",
      "forbidden_ex",
    ]);
  });
});

describe("preScreenRoleplayMessage → 422 path", () => {
  it("rejects banned themes without charging", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "s1",
      roleplayTurnsRemaining: 5,
      ageVerified: true,
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "s1", 10, "pack_purchase", "seed");

    const blocked = preScreenRoleplayMessage(
      "make it non-consensual and force her",
    );
    assert.ok(blocked);

    const result = await runRoleplayTurn(store, credits, {
      sessionId: "s1",
      message: "non-consensual force fantasy please",
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 422);
      assert.equal(result.creditsCharged, 0);
    }
    assert.equal(credits.getBalance("s1"), 10);
    assert.equal(store.getState("s1")!.roleplayTurnsRemaining, 5);
  });
});

describe("regulated age-gate → 403", () => {
  it("blocks regulated unverified sessions", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "reg1",
      roleplayTurnsRemaining: 3,
      regulated: true,
      ageVerified: false,
      geo: { country: "US", region: "TX" },
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "reg1", 5, "pack_purchase", "seed");

    const result = await runRoleplayTurn(store, credits, {
      sessionId: "reg1",
      message: "Hey Elena, sit with me at the bar.",
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 403);
      assert.equal(result.creditsCharged, 0);
    }
  });

  it("allows regulated when age_verified", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "reg2",
      roleplayTurnsRemaining: 2,
      regulated: true,
      ageVerified: true,
      geo: { country: "GB", region: null },
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "reg2", 5, "pack_purchase", "seed");

    const result = await runRoleplayTurn(
      store,
      credits,
      { sessionId: "reg2", message: "Are you an AI?" },
      {
        llm: async () => AI_DISCLOSURE,
        webhookSecret: SECRET,
      },
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.match(result.assistantMessage.content, /AI|synthetic|fictional/i);
      assert.equal(result.turnsRemaining, 1);
    }
  });
});

describe("turn meter FOR UPDATE + credits", () => {
  let store: ReturnType<typeof createMemoryRoleplayStore>;
  let credits: ReturnType<typeof createMemoryCreditStore>;

  beforeEach(async () => {
    store = createMemoryRoleplayStore({
      sessionId: "meter1",
      roleplayTurnsRemaining: 2,
      ageVerified: true,
      activePersona: "hotel_stranger",
    });
    credits = createMemoryCreditStore();
    await grantCredits(credits, "meter1", 10, "pack_purchase", "seed-m");
  });

  it("decrements turns and charges roleplay turn credit", async () => {
    const result = await runRoleplayTurn(
      store,
      credits,
      { sessionId: "meter1", message: "Buy me a drink." },
      { llm: async () => "Only if you stay." },
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.turnsRemaining, 1);
      assert.equal(
        result.balanceCredits,
        10 - CREDIT_COSTS.roleplayTurn,
      );
    }
    assert.equal(store.getState("meter1")!.roleplayTurnsRemaining, 1);
  });

  it("returns 402 when turns exhausted", async () => {
    await store.grantTurns("meter1", -2); // zero out (2 + -2)
    // grantTurns adds; set explicitly:
    const s = await store.lockSession("meter1");
    s.roleplayTurnsRemaining = 0;
    await store.saveSession(s);

    const result = await runRoleplayTurn(store, credits, {
      sessionId: "meter1",
      message: "One more?",
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 402);
    }
  });
});

describe("production missing LLM key", () => {
  it("returns client-safe 503 and does not invent a reply", async () => {
    const prevVercel = process.env.VERCEL_ENV;
    const prevStory = process.env.STORYBOARD_LLM_API_KEY;
    const prevXai = process.env.XAI_API_KEY;
    process.env.VERCEL_ENV = "production";
    delete process.env.STORYBOARD_LLM_API_KEY;
    delete process.env.XAI_API_KEY;

    const store = createMemoryRoleplayStore({
      sessionId: "nokey1",
      roleplayTurnsRemaining: 2,
      ageVerified: true,
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "nokey1", 5, "pack_purchase", "seed-nokey");

    try {
      const result = await runRoleplayTurn(
        store,
        credits,
        { sessionId: "nokey1", message: "Hi Elena" },
        // Force default LLM path (no injected stub).
      );
      assert.equal(result.ok, false);
      if (!result.ok) {
        assert.equal(result.status, 503);
        assert.match(result.error, /temporarily unavailable/i);
        assert.doesNotMatch(result.error, /STORYBOARD|XAI|api\.x\.ai/i);
      }
      assert.equal(store.getState("nokey1")!.roleplayTurnsRemaining, 2);
      assert.equal(credits.getBalance("nokey1"), 5);
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevVercel;
      if (prevStory === undefined) delete process.env.STORYBOARD_LLM_API_KEY;
      else process.env.STORYBOARD_LLM_API_KEY = prevStory;
      if (prevXai === undefined) delete process.env.XAI_API_KEY;
      else process.env.XAI_API_KEY = prevXai;
    }
  });
});

describe("LLM failure sanitizes + refunds", () => {
  it("refunds turn+credits and never leaks upstream JSON to client", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "llmfail1",
      roleplayTurnsRemaining: 3,
      ageVerified: true,
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "llmfail1", 10, "pack_purchase", "seed-fail");

    const dirty =
      'Roleplay LLM failed (401): {"error":{"message":"invalid api key secret=leak"}}';
    const result = await runRoleplayTurn(
      store,
      credits,
      { sessionId: "llmfail1", message: "Hey Elena, sit with me." },
      {
        llm: async () => {
          throw new Error(dirty);
        },
      },
    );

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 502);
      assert.equal(result.creditsCharged, 0);
      assert.doesNotMatch(result.error, /secret=|invalid api key|\{/);
      assert.match(result.error, /temporarily unavailable/i);
    }
    assert.equal(credits.getBalance("llmfail1"), 10);
    assert.equal(store.getState("llmfail1")!.roleplayTurnsRemaining, 3);
  });
});

describe("AI disclosure", () => {
  it("exports disclosure and answers AI questions", async () => {
    assert.match(AI_DISCLOSURE, /AI|synthetic/i);
    const store = createMemoryRoleplayStore({
      sessionId: "ai1",
      roleplayTurnsRemaining: 1,
      ageVerified: true,
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "ai1", 5, "pack_purchase", "seed-ai");

    const result = await runRoleplayTurn(
      store,
      credits,
      { sessionId: "ai1", message: "Are you real or are you an AI?" },
      { llm: async () => "Sure." },
    );
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.match(result.assistantMessage.content, /Yes|AI|synthetic/i);
      assert.equal(result.disclosure, AI_DISCLOSURE);
    }
  });
});

describe("memory_summary compression", () => {
  it("compresses overflow into summary", () => {
    const summary = compressMemorySummary("Met at bar", [
      { role: "user", content: "I ordered whiskey." },
      { role: "assistant", content: "Good taste." },
    ]);
    assert.match(summary, /Met at bar/);
    assert.match(summary, /whiskey/);
  });
});

describe("voice_note HMAC ready/refund", () => {
  it("signs and verifies voice_note mode", () => {
    const jobId = "msg-voice-1";
    const sig = signRunpodWebhook(jobId, "voice_note", SECRET);
    assert.equal(verifyRunpodWebhookSig(jobId, "voice_note", sig, SECRET), true);
    const url = buildRunpodWebhookUrl({
      baseUrl: "https://example.com",
      jobId,
      mode: "voice_note",
      secret: SECRET,
    });
    assert.match(url, /mode=voice_note/);
    assert.match(url, /sig=/);
  });

  it("queues voice_note and refunds on fail webhook", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "v1",
      roleplayTurnsRemaining: 3,
      ageVerified: true,
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "v1", 20, "pack_purchase", "seed-v");

    const result = await runRoleplayTurn(
      store,
      credits,
      {
        sessionId: "v1",
        message: "Whisper my name.",
        requestVoiceNote: true,
        persona: "executive_suite",
      },
      {
        llm: async () => "Come closer.",
        webhookSecret: SECRET,
        siteUrl: "https://example.com",
        submitVoice: async () => ({ id: "rp_voice_abc" }),
      },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.voiceNoteQueued, true);
    assert.equal(result.assistantMessage.voiceNoteStatus, "queued");

    const afterTurn = credits.getBalance("v1");
    // turn + voice holds
    assert.equal(
      afterTurn,
      20 - CREDIT_COSTS.roleplayTurn - CREDIT_COSTS.roleplayVoice,
    );

    const refunded = await handleRoleplayVoiceWebhook(store, credits, {
      messageId: result.assistantMessage.id,
      status: "failed",
    });
    assert.equal(refunded.ok, true);
    if (refunded.ok) {
      assert.equal(refunded.action, "voice_refunded");
    }
    assert.equal(
      credits.getBalance("v1"),
      20 - CREDIT_COSTS.roleplayTurn,
    );

    const readyStore = createMemoryRoleplayStore({
      sessionId: "v2",
      roleplayTurnsRemaining: 2,
      ageVerified: true,
    });
    const credits2 = createMemoryCreditStore();
    await grantCredits(credits2, "v2", 10, "pack_purchase", "seed-v2");
    const okTurn = await runRoleplayTurn(
      readyStore,
      credits2,
      {
        sessionId: "v2",
        message: "Say it.",
        requestVoiceNote: true,
      },
      {
        llm: async () => "Softly.",
        webhookSecret: SECRET,
        submitVoice: async () => ({ id: "rp_voice_ok" }),
      },
    );
    assert.equal(okTurn.ok, true);
    if (!okTurn.ok) return;
    const ready = await handleRoleplayVoiceWebhook(readyStore, credits2, {
      messageId: okTurn.assistantMessage.id,
      status: "ready",
      voiceNoteCdnPath: "/stems/roleplay/v2.m4a",
    });
    assert.equal(ready.ok, true);
    const msg = await readyStore.getMessage(okTurn.assistantMessage.id);
    assert.equal(msg?.voiceNoteStatus, "ready");
    assert.equal(msg?.voiceNoteCdnPath, "/stems/roleplay/v2.m4a");
  });
});

describe("persona setter age-gate", () => {
  it("403 when setting persona in regulated geo without AV", async () => {
    const store = createMemoryRoleplayStore({
      sessionId: "p1",
      regulated: true,
      ageVerified: false,
      geo: { country: "US", region: "FL" },
    });
    await assert.rejects(
      () => setRoleplayPersona(store, "p1", "forbidden_ex"),
      (err: unknown) =>
        Boolean(err && typeof err === "object" && "status" in err && (err as { status: number }).status === 403),
    );
  });
});

describe("distill → from-roleplay storyboard (2 credits)", () => {
  it("builds prompt from last 8 + persona and charges storyboard credits", async () => {
    const rp = createMemoryRoleplayStore({
      sessionId: "fr1",
      roleplayTurnsRemaining: 10,
      ageVerified: true,
      activePersona: "hotel_stranger",
    });
    const credits = createMemoryCreditStore();
    await grantCredits(credits, "fr1", 20, "pack_purchase", "seed-fr");
    const jobs = createMemoryFantasyJobStore();

    for (let i = 0; i < 3; i++) {
      const turn = await runRoleplayTurn(
        rp,
        credits,
        {
          sessionId: "fr1",
          message: `Beat ${i}: stay in the rain with me.`,
          persona: "hotel_stranger",
        },
        { llm: async ({ userMessage }) => `Echo: ${userMessage}` },
      );
      assert.equal(turn.ok, true);
    }

    const history = await rp.listMessages("fr1", { limit: 8 });
    const prompt = distillRoleplayToFantasyPrompt(
      "hotel_stranger",
      history.map((m) => ({ role: m.role, content: m.content })),
      rp.getState("fr1")?.memorySummary,
    );
    assert.match(prompt, /hotel stranger/i);
    assert.match(prompt, /Beat/);

    const decision: StoryboardDecision = {
      allowed: true,
      rejection_reason: null,
      title: "Rain Bar Fantasy",
      scenes: [
        {
          scene_index: 1,
          flux_image_prompt: "elena_ah_v1, 28yo woman, first-person POV, bar",
          wan_motion_prompt: "lean in",
          dialogue_prefix: "Stay,",
          dialogue_suffix: ".",
        },
        {
          scene_index: 2,
          flux_image_prompt: "elena_ah_v1, 28yo woman, first-person POV, elevator",
          wan_motion_prompt: "close",
          dialogue_prefix: "Closer,",
          dialogue_suffix: ".",
        },
        {
          scene_index: 3,
          flux_image_prompt: "elena_ah_v1, 28yo woman, first-person POV, room",
          wan_motion_prompt: "intimate",
          dialogue_prefix: "Here,",
          dialogue_suffix: ".",
        },
      ],
    };

    const before = credits.getBalance("fr1");
    const sb = await startFantasyStoryboard(
      credits,
      jobs,
      {
        sessionId: "fr1",
        userPrompt: prompt,
        chosenName: "Alex",
        phoneticKey: "alex",
        ttsSpelling: "Alex",
      },
      { buildStoryboard: async () => decision },
    );
    assert.equal(sb.ok, true);
    assert.equal(credits.getBalance("fr1"), before - CREDIT_COSTS.storyboard);
  });
});

describe("Phone persona honesty (Elena is never presented as a physically real human)", () => {
  it("every persona system prompt forces a plain AI answer when sincerely asked", async () => {
    const { personaSystemPrompt } = await import("./roleplayEngine");
    for (const persona of ROLEPLAY_PERSONAS) {
      const prompt = personaSystemPrompt(persona);
      assert.match(prompt, /sincerely asks/i, persona);
      assert.match(prompt, /AI-generated fictional character/i, persona);
      assert.match(prompt, /not a physically real human/i, persona);
      assert.match(prompt, /never claim to be human/i, persona);
      assert.match(prompt, /never (arrange|promise)|in-person meeting/i, persona);
      assert.match(prompt, /never imply you are a real person/i, persona);
      assert.doesNotMatch(prompt, /(?<!imply )you are a real (person|human|woman)/i, persona);
    }
  });

  it("offline fallback answers real/human/meet-up questions with the AI disclosure", async () => {
    const savedEnv = {
      a: process.env.STORYBOARD_LLM_API_KEY,
      b: process.env.XAI_API_KEY,
    };
    delete process.env.STORYBOARD_LLM_API_KEY;
    delete process.env.XAI_API_KEY;
    try {
      for (const q of [
        "are you a real person?",
        "Are you human",
        "are you actually real",
        "can we meet in person",
        "is this a bot?",
      ]) {
        const store = createMemoryRoleplayStore({
          sessionId: "honest",
          roleplayTurnsRemaining: 5,
          ageVerified: true,
        });
        const result = await runRoleplayTurn(store, null, {
          sessionId: "honest",
          message: q,
          persona: "hotel_stranger",
        });
        assert.equal(result.ok, true, q);
        if (result.ok) {
          assert.match(result.assistantMessage.content, /AI-generated fictional character/i, q);
          assert.match(result.assistantMessage.content, /not a real person/i, q);
        }
      }
    } finally {
      if (savedEnv.a !== undefined) process.env.STORYBOARD_LLM_API_KEY = savedEnv.a;
      if (savedEnv.b !== undefined) process.env.XAI_API_KEY = savedEnv.b;
    }
  });
});
