import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import {
  createMemoryCreditStore,
  grantCredits,
  CREDIT_COSTS,
} from "./credits";
import {
  canAccessEpisodeNodes,
  filterCatalogEpisodes,
  CATALOG_EPISODE_WHERE,
} from "./fantasyAccess";
import {
  preScreenFantasyPrompt,
  HARD_BLOCK_PATTERNS,
  type StoryboardDecision,
} from "./fantasyDirector";
import { createMemoryFantasyJobStore } from "./fantasyJobs";
import {
  handleRunpodCallback,
  startFantasyAnimate,
  startFantasyStoryboard,
} from "./fantasyPipeline";
import {
  buildRunpodWebhookUrl,
  signRunpodWebhook,
  verifyRunpodWebhookSig,
} from "./runpodWebhook";
import { matchCreditPackSku } from "./creditPacks";

const SECRET = "runpod_test_webhook_secret";

function allowedStoryboard(): StoryboardDecision {
  return {
    allowed: true,
    rejection_reason: null,
    title: "Rain on the Glass",
    scenes: [
      {
        scene_index: 1,
        flux_image_prompt:
          "elena_ah_v1, 28yo woman, first-person POV, soft lamp, hotel window",
        wan_motion_prompt: "slow lean-in, eye contact, rain reflections",
        dialogue_prefix: "I saved this seat for you,",
        dialogue_suffix: "—tell me what kept you.",
      },
      {
        scene_index: 2,
        flux_image_prompt:
          "elena_ah_v1, 28yo woman, first-person POV, closer framing, warm light",
        wan_motion_prompt: "whisper lean, shoulder turn",
        dialogue_prefix: "Stay right here,",
        dialogue_suffix: ".",
      },
      {
        scene_index: 3,
        flux_image_prompt:
          "elena_ah_v1, 28yo woman, first-person POV, intimate over-shoulder",
        wan_motion_prompt: "breathing close, soft smile",
        dialogue_prefix: "Good.",
        dialogue_suffix: "Don't look away.",
      },
    ],
  };
}

describe("HARD_BLOCK_PATTERNS / preScreenFantasyPrompt", () => {
  it("exports block patterns", () => {
    assert.ok(HARD_BLOCK_PATTERNS.length >= 4);
  });

  it("blocklist rejects without charging credits (0 credits)", async () => {
    const credits = createMemoryCreditStore();
    const jobs = createMemoryFantasyJobStore();
    await grantCredits(credits, "sess-1", 20, "pack_purchase", "seed");

    const result = await startFantasyStoryboard(
      credits,
      jobs,
      {
        sessionId: "sess-1",
        userPrompt: "Make her a schoolgirl in a teen uniform",
        chosenName: "Alex",
        phoneticKey: "alex",
        ttsSpelling: "Alex",
      },
      {
        buildStoryboard: async () => {
          throw new Error("LLM must not be called on hard block");
        },
      },
    );

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.creditsCharged, 0);
    }
    assert.equal(credits.getBalance("sess-1"), 20);
    assert.match(
      preScreenFantasyPrompt("non-consensual force fantasy") ?? "",
      /restricted/i,
    );
  });

  it("accepts consensual adult prompts past pre-screen", () => {
    assert.equal(
      preScreenFantasyPrompt(
        "A rainy hotel room reunion with slow romantic tension and eye contact.",
      ),
      null,
    );
  });
});

describe("RunPod webhook HMAC", () => {
  it("signs and verifies HMAC-SHA256(jobId:mode)", () => {
    const jobId = "job-abc";
    const sig = signRunpodWebhook(jobId, "storyboard", SECRET);
    assert.equal(verifyRunpodWebhookSig(jobId, "storyboard", sig, SECRET), true);
    assert.equal(verifyRunpodWebhookSig(jobId, "animate", sig, SECRET), false);
    assert.equal(
      verifyRunpodWebhookSig(jobId, "storyboard", "deadbeef", SECRET),
      false,
    );
  });

  it("embeds sig query on webhook URL", () => {
    const url = buildRunpodWebhookUrl({
      baseUrl: "https://example.com",
      jobId: "j1",
      mode: "animate",
      secret: SECRET,
    });
    const parsed = new URL(url);
    assert.equal(parsed.pathname, "/api/webhooks/runpod");
    assert.equal(parsed.searchParams.get("jobId"), "j1");
    assert.equal(parsed.searchParams.get("mode"), "animate");
    const sig = parsed.searchParams.get("sig");
    assert.ok(sig);
    assert.equal(verifyRunpodWebhookSig("j1", "animate", sig, SECRET), true);
  });
});

describe("refund on GPU fail", () => {
  it("refunds storyboard hold when RunPod fails/times out", async () => {
    const credits = createMemoryCreditStore();
    const jobs = createMemoryFantasyJobStore();
    await grantCredits(credits, "sess-gpu", 10, "pack_purchase", "seed-gpu");

    const started = await startFantasyStoryboard(
      credits,
      jobs,
      {
        sessionId: "sess-gpu",
        userPrompt:
          "A consensual romantic evening with Elena by the window, soft rain.",
        chosenName: "Jordan",
        phoneticKey: "jordan",
        ttsSpelling: "Jordan",
      },
      {
        buildStoryboard: async () => allowedStoryboard(),
        submitRunpod: async () => ({ id: "rp_sb_1" }),
        webhookSecret: SECRET,
        siteUrl: "https://example.com",
      },
    );
    assert.equal(started.ok, true);
    assert.equal(credits.getBalance("sess-gpu"), 10 - CREDIT_COSTS.storyboard);

    if (!started.ok) return;
    const cb = await handleRunpodCallback(credits, jobs, {
      jobId: started.jobId,
      mode: "storyboard",
      status: "FAILED",
      error: "cuda OOM",
    });
    assert.equal(cb.action, "refunded_gpu_fail");
    assert.equal(credits.getBalance("sess-gpu"), 10);
    assert.equal((await jobs.get(started.jobId))?.status, "failed");
  });
});

describe("owner_session isolation", () => {
  it("blocks animate for non-owner session", async () => {
    const credits = createMemoryCreditStore();
    const jobs = createMemoryFantasyJobStore();
    await grantCredits(credits, "owner", 30, "pack_purchase", "seed-o");
    await grantCredits(credits, "intruder", 30, "pack_purchase", "seed-i");

    const started = await startFantasyStoryboard(
      credits,
      jobs,
      {
        sessionId: "owner",
        userPrompt:
          "Consensual slow-burn POV with soft lighting and whispered lines.",
        chosenName: "Sam",
        phoneticKey: "sam",
        ttsSpelling: "Sam",
      },
      {
        buildStoryboard: async () => allowedStoryboard(),
        submitRunpod: async () => ({ id: "rp_1" }),
      },
    );
    assert.equal(started.ok, true);
    if (!started.ok) return;

    await handleRunpodCallback(credits, jobs, {
      jobId: started.jobId,
      mode: "storyboard",
      status: "COMPLETED",
      output: {
        mode: "storyboard",
        keyframes: [
          { scene_index: 1, keyframe_cdn_path: "/private/o/j/s1.jpg" },
          { scene_index: 2, keyframe_cdn_path: "/private/o/j/s2.jpg" },
          { scene_index: 3, keyframe_cdn_path: "/private/o/j/s3.jpg" },
        ],
        preview_voice_cdn_path: "/private/o/j/s1_tease.m4a",
      },
    });

    const denied = await startFantasyAnimate(credits, jobs, {
      jobId: started.jobId,
      sessionId: "intruder",
    });
    assert.equal(denied.ok, false);
    if (!denied.ok) {
      assert.equal(denied.error, "owner_session_mismatch");
      assert.equal(denied.creditsCharged, 0);
    }
    assert.equal(credits.getBalance("intruder"), 30);

    const allowed = await startFantasyAnimate(credits, jobs, {
      jobId: started.jobId,
      sessionId: "owner",
      submitRunpod: async () => ({ id: "rp_anim" }),
    });
    assert.equal(allowed.ok, true);
  });

  it("catalog excludes custom episodes; custom nodes need owner (+ AV if regulated)", () => {
    assert.match(CATALOG_EPISODE_WHERE, /is_custom = FALSE/);
    assert.match(CATALOG_EPISODE_WHERE, /published = TRUE/);

    const rows = [
      {
        id: "pub",
        is_custom: false,
        published: true,
        owner_session_id: null,
      },
      {
        id: "custom",
        is_custom: true,
        published: false,
        owner_session_id: "owner",
      },
      {
        id: "draft",
        is_custom: false,
        published: false,
        owner_session_id: null,
      },
    ];
    assert.deepEqual(
      filterCatalogEpisodes(rows).map((r) => r.id),
      ["pub"],
    );

    assert.equal(
      canAccessEpisodeNodes(rows[1]!, {
        sessionId: "owner",
        ageVerified: true,
        regulated: true,
      }).allowed,
      true,
    );
    assert.equal(
      canAccessEpisodeNodes(rows[1]!, {
        sessionId: "other",
        ageVerified: true,
        regulated: false,
      }).reason,
      "owner_session_mismatch",
    );
    assert.equal(
      canAccessEpisodeNodes(rows[1]!, {
        sessionId: "owner",
        ageVerified: false,
        regulated: true,
      }).reason,
      "age_verification_required",
    );
  });
});

describe("credit packs + grantCredits idempotency", () => {
  it("matches Fanvue/NOWPayments pack SKUs", () => {
    const p10f = matchCreditPackSku("credits-pack-10-fanvue");
    assert.equal(p10f?.credits, 10);
    assert.equal(p10f?.priceUsd, 14.99);
    const p10c = matchCreditPackSku("credits-pack-10-crypto");
    assert.equal(p10c?.credits, 10);
    assert.equal(p10c?.priceUsd, 11.99);
    const p30f = matchCreditPackSku("credits-pack-30-fanvue");
    assert.equal(p30f?.credits, 30);
    assert.equal(p30f?.priceUsd, 34.99);
    const p30c = matchCreditPackSku("credits-pack-30-crypto");
    assert.equal(p30c?.credits, 30);
    assert.equal(p30c?.priceUsd, 27.99);
  });

  it("grantCredits is idempotent on reference_key", async () => {
    const store = createMemoryCreditStore();
    const a = await grantCredits(
      store,
      "s1",
      10,
      "pack_purchase",
      "pay_1",
    );
    const b = await grantCredits(
      store,
      "s1",
      10,
      "pack_purchase",
      "pay_1",
    );
    assert.equal(a.granted, true);
    assert.equal(b.duplicate, true);
    assert.equal(store.getBalance("s1"), 10);
  });
});

describe("animate complete private episode", () => {
  beforeEach(() => {
    // no shared singleton — each test uses local stores
  });

  it("writes private episode, name_audio_cache, entitlement", async () => {
    const credits = createMemoryCreditStore();
    const jobs = createMemoryFantasyJobStore();
    await grantCredits(credits, "sess-c", 20, "pack_purchase", "seed-c");

    const started = await startFantasyStoryboard(
      credits,
      jobs,
      {
        sessionId: "sess-c",
        userPrompt:
          "Consensual romantic POV night with Elena, soft rain and warm lamps.",
        chosenName: "Riley",
        phoneticKey: "riley",
        ttsSpelling: "Riley",
      },
      { buildStoryboard: async () => allowedStoryboard() },
    );
    assert.ok(started.ok);
    if (!started.ok) return;

    await handleRunpodCallback(credits, jobs, {
      jobId: started.jobId,
      mode: "storyboard",
      status: "COMPLETED",
      output: {
        keyframes: [
          { scene_index: 1, keyframe_cdn_path: "/p/s1.jpg" },
          { scene_index: 2, keyframe_cdn_path: "/p/s2.jpg" },
          { scene_index: 3, keyframe_cdn_path: "/p/s3.jpg" },
        ],
        preview_voice_cdn_path: "/p/tease.m4a",
      },
    });

    await startFantasyAnimate(credits, jobs, {
      jobId: started.jobId,
      sessionId: "sess-c",
    });

    const done = await handleRunpodCallback(credits, jobs, {
      jobId: started.jobId,
      mode: "animate",
      status: "COMPLETED",
      output: {
        scenes: [
          {
            scene_index: 1,
            hls_directory_path: "/p/hls_s1/",
            prefix_stem_path: "/p/s1_prefix.m4a",
            name_stem_path: "/p/name.m4a",
            suffix_stem_path: "/p/s1_suffix.m4a",
          },
          {
            scene_index: 2,
            hls_directory_path: "/p/hls_s2/",
            prefix_stem_path: "/p/s2_prefix.m4a",
            name_stem_path: "/p/name.m4a",
            suffix_stem_path: "/p/s2_suffix.m4a",
          },
          {
            scene_index: 3,
            hls_directory_path: "/p/hls_s3/",
            prefix_stem_path: "/p/s3_prefix.m4a",
            name_stem_path: "/p/name.m4a",
            suffix_stem_path: "/p/s3_suffix.m4a",
          },
        ],
      },
    });

    assert.equal(done.action, "completed_private_episode");
    const job = await jobs.get(started.jobId);
    assert.equal(job?.status, "completed");
    assert.ok(job?.episodeId);
    const ep = await jobs.getEpisode(job!.episodeId!);
    assert.equal(ep?.isCustom, true);
    assert.equal(ep?.published, false);
    assert.equal(ep?.ownerSessionId, "sess-c");
    const audio = await jobs.getNameAudio("riley");
    assert.equal(audio?.bunnyObjectKey, "/p/name.m4a");
    const ents = await jobs.listEntitlements("sess-c");
    assert.equal(ents.length, 1);
    assert.equal(ents[0]?.episodeId, job?.episodeId);
  });
});
