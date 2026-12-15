/**
 * Orchestration helpers for storyboard / animate / RunPod callback.
 * Pure logic + injectable stores — used by API routes and unit tests.
 */

import {
  CREDIT_COSTS,
  InsufficientCreditsError,
  refundCredits,
  reserveCredits,
  type CreditStore,
} from "./credits";
import {
  buildFantasyStoryboard,
  preScreenFantasyPrompt,
  type GeneratedSceneSpec,
  type StoryboardDecision,
} from "./fantasyDirector";
import {
  canAccessEpisodeNodes,
  type EpisodeAccessRow,
  type SessionAccessContext,
} from "./fantasyAccess";
import {
  newEpisodeId,
  newFantasyJobId,
  nodeKeyForScene,
  type FantasyJob,
  type FantasyJobStore,
  type FantasySceneArtifact,
} from "./fantasyJobs";
import {
  CLIENT_SAFE_LLM_ERROR,
  UpstreamLlmError,
  clientSafeLlmError,
  resolvePublicAppUrl,
  resolveStoryboardLlmApiKeySource,
} from "./llmConfig";
import {
  buildRunpodRunBody,
  buildRunpodWebhookUrl,
  type RunpodWebhookMode,
} from "./runpodWebhook";
import { fantasyCreditCost } from "./escalationMeter";

export type StoryboardRequest = {
  sessionId: string;
  userPrompt: string;
  chosenName: string;
  phoneticKey: string;
  ttsSpelling: string;
};

export type StoryboardResult =
  | {
      ok: true;
      jobId: string;
      status: FantasyJob["status"];
      balanceCredits: number;
      title: string;
      scenes: GeneratedSceneSpec[];
      runpodSubmitted: boolean;
    }
  | {
      ok: false;
      error: string;
      status?: number;
      creditsCharged: number;
      balanceCredits?: number;
    };

export type AnimateResult =
  | {
      ok: true;
      jobId: string;
      status: FantasyJob["status"];
      balanceCredits: number;
      runpodSubmitted: boolean;
    }
  | {
      ok: false;
      error: string;
      status?: number;
      creditsCharged: number;
      balanceCredits?: number;
    };

export type RunpodCallbackPayload = {
  jobId: string;
  mode: RunpodWebhookMode;
  status?: string;
  output?: {
    mode?: string;
    job_id?: string;
    keyframes?: Array<{ scene_index: number; keyframe_cdn_path: string }>;
    preview_voice_cdn_path?: string;
    scenes?: Array<{
      scene_index: number;
      hls_directory_path: string;
      prefix_stem_path: string;
      name_stem_path: string;
      suffix_stem_path: string;
    }>;
  };
  error?: string;
};

export type RunpodSubmitter = (opts: {
  mode: RunpodWebhookMode;
  body: ReturnType<typeof buildRunpodRunBody>;
}) => Promise<{ id: string }>;

export type StoryboardBuilder = (
  userPrompt: string,
  chosenName: string,
) => Promise<StoryboardDecision>;

const defaultSubmitter: RunpodSubmitter = async () => {
  // Scaffold: no live RunPod call — routes still build signed webhook URLs.
  return { id: `rp_stub_${Date.now()}` };
};

export async function startFantasyStoryboard(
  creditStore: CreditStore,
  jobStore: FantasyJobStore,
  req: StoryboardRequest,
  opts?: {
    buildStoryboard?: StoryboardBuilder;
    submitRunpod?: RunpodSubmitter;
    siteUrl?: string;
    webhookSecret?: string;
    /** Tension/Trust score — Room 412 Key unlocks fantasy credit discount. */
    escalationScore?: number;
  },
): Promise<StoryboardResult> {
  const pre = preScreenFantasyPrompt(req.userPrompt);
  if (pre) {
    // Blocklist / length fail → 0 credits charged.
    return { ok: false, error: pre, status: 400, creditsCharged: 0 };
  }

  const jobId = newFantasyJobId();
  const holdKey = `job_storyboard:${jobId}`;
  const storyboardCost = fantasyCreditCost(
    "storyboard",
    opts?.escalationScore ?? 0,
  );

  let reservedAmount = 0;
  try {
    const reserved = await reserveCredits(
      creditStore,
      req.sessionId,
      storyboardCost,
      "storyboard_hold",
      holdKey,
    );
    reservedAmount = storyboardCost;

    const build = opts?.buildStoryboard ?? buildFantasyStoryboard;
    const decision = await build(req.userPrompt, req.chosenName);

    if (!decision.allowed) {
      await refundCredits(
        creditStore,
        req.sessionId,
        reservedAmount || storyboardCost,
        "storyboard_refund",
        `job_refund:${jobId}:storyboard`,
      );
      await jobStore.create({
        id: jobId,
        sessionId: req.sessionId,
        episodeId: null,
        userPrompt: req.userPrompt,
        chosenNameSnapshot: req.chosenName,
        phoneticKeySnapshot: req.phoneticKey,
        ttsSpellingSnapshot: req.ttsSpelling,
        status: "rejected",
        rejectionReason: decision.rejection_reason,
        runpodStoryboardJobId: null,
        runpodVideoJobId: null,
        creditsReserved: 0,
        title: null,
        scenes: [],
        sceneArtifacts: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      return {
        ok: false,
        error: decision.rejection_reason ?? "rejected",
        status: 422,
        creditsCharged: 0,
        balanceCredits: reserved.balanceCredits + (reservedAmount || storyboardCost),
      };
    }

    const siteUrl = opts?.siteUrl ?? resolvePublicAppUrl();
    const secret =
      opts?.webhookSecret ?? process.env.RUNPOD_WEBHOOK_SECRET ?? "dev_webhook_secret";
    const webhook = buildRunpodWebhookUrl({
      baseUrl: siteUrl,
      jobId,
      mode: "storyboard",
      secret,
    });
    const body = buildRunpodRunBody(
      {
        mode: "storyboard",
        job_id: jobId,
        session_id: req.sessionId,
        tts_spelling: req.ttsSpelling,
        scenes: decision.scenes,
      },
      webhook,
    );
    const submit = opts?.submitRunpod ?? defaultSubmitter;
    const rp = await submit({ mode: "storyboard", body });

    await jobStore.create({
      id: jobId,
      sessionId: req.sessionId,
      episodeId: null,
      userPrompt: req.userPrompt,
      chosenNameSnapshot: req.chosenName,
      phoneticKeySnapshot: req.phoneticKey,
      ttsSpellingSnapshot: req.ttsSpelling,
      status: "rendering_storyboard",
      rejectionReason: null,
      runpodStoryboardJobId: rp.id,
      runpodVideoJobId: null,
      creditsReserved: storyboardCost,
      title: decision.title,
      scenes: decision.scenes,
      sceneArtifacts: decision.scenes.map((s) => ({
        sceneIndex: s.scene_index,
        nodeKey: nodeKeyForScene(s.scene_index),
        keyframeCdnPath: null,
        previewVoiceCdnPath: null,
        hlsDirectoryPath: null,
        prefixStemPath: null,
        nameStemPath: null,
        suffixStemPath: null,
      })),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    return {
      ok: true,
      jobId,
      status: "rendering_storyboard",
      balanceCredits: reserved.balanceCredits,
      title: decision.title,
      scenes: decision.scenes,
      runpodSubmitted: true,
    };
  } catch (err) {
    if (reservedAmount > 0) {
      await refundCredits(
        creditStore,
        req.sessionId,
        reservedAmount,
        "job_refund",
        `job_refund:${jobId}:storyboard`,
      ).catch(() => undefined);
    }
    if (err instanceof InsufficientCreditsError) {
      return {
        ok: false,
        error: "insufficient_credits",
        status: 402,
        creditsCharged: 0,
        balanceCredits: err.available,
      };
    }
    const upstreamStatus =
      err instanceof UpstreamLlmError && err.status >= 400 ? err.status : 502;
    console.error("[fantasyPipeline] storyboard failed; refunded hold", {
      jobId,
      sessionId: req.sessionId,
      status: upstreamStatus,
      keySource: resolveStoryboardLlmApiKeySource(),
      errorName: err instanceof Error ? err.name : "unknown",
      errorType: err instanceof UpstreamLlmError ? err.errorType ?? null : null,
      // Short non-secret hint only (never upstream bodies / keys).
      errorHint:
        err instanceof Error
          ? err.message.replace(/xai-[^\s"']+/gi, "[redacted]").slice(0, 160)
          : null,
    });
    return {
      ok: false,
      error: clientSafeLlmError(err, CLIENT_SAFE_LLM_ERROR),
      status: upstreamStatus === 503 ? 503 : 502,
      creditsCharged: 0,
    };
  }
}

export async function startFantasyAnimate(
  creditStore: CreditStore,
  jobStore: FantasyJobStore,
  opts: {
    jobId: string;
    sessionId: string;
    submitRunpod?: RunpodSubmitter;
    siteUrl?: string;
    webhookSecret?: string;
    escalationScore?: number;
  },
): Promise<AnimateResult> {
  const job = await jobStore.get(opts.jobId);
  if (!job) {
    return { ok: false, error: "job_not_found", status: 404, creditsCharged: 0 };
  }
  if (job.sessionId !== opts.sessionId) {
    return { ok: false, error: "owner_session_mismatch", status: 403, creditsCharged: 0 };
  }
  if (job.status !== "awaiting_approval") {
    return {
      ok: false,
      error: `invalid_status:${job.status}`,
      status: 409,
      creditsCharged: 0,
    };
  }

  const holdKey = `job_animate:${opts.jobId}`;
  const animateCost = fantasyCreditCost(
    "animate",
    opts.escalationScore ?? 0,
  );
  try {
    const reserved = await reserveCredits(
      creditStore,
      opts.sessionId,
      animateCost,
      "animate_hold",
      holdKey,
    );

    const siteUrl = opts.siteUrl ?? resolvePublicAppUrl();
    const secret =
      opts.webhookSecret ?? process.env.RUNPOD_WEBHOOK_SECRET ?? "dev_webhook_secret";
    const webhook = buildRunpodWebhookUrl({
      baseUrl: siteUrl,
      jobId: opts.jobId,
      mode: "animate",
      secret,
    });
    const body = buildRunpodRunBody(
      {
        mode: "animate",
        job_id: opts.jobId,
        session_id: opts.sessionId,
        tts_spelling: job.ttsSpellingSnapshot,
        scenes: job.scenes.map((s, i) => ({
          scene_index: s.scene_index,
          wan_motion_prompt: s.wan_motion_prompt,
          dialogue_prefix: s.dialogue_prefix,
          dialogue_suffix: s.dialogue_suffix,
          signed_keyframe_url: job.sceneArtifacts[i]?.keyframeCdnPath ?? "",
        })),
      },
      webhook,
    );
    const submit = opts.submitRunpod ?? defaultSubmitter;
    const rp = await submit({ mode: "animate", body });

    await jobStore.update(opts.jobId, {
      status: "rendering_video",
      runpodVideoJobId: rp.id,
      creditsReserved: job.creditsReserved + animateCost,
    });

    return {
      ok: true,
      jobId: opts.jobId,
      status: "rendering_video",
      balanceCredits: reserved.balanceCredits,
      runpodSubmitted: true,
    };
  } catch (err) {
    if (err instanceof InsufficientCreditsError) {
      return {
        ok: false,
        error: "insufficient_credits",
        status: 402,
        creditsCharged: 0,
        balanceCredits: err.available,
      };
    }
    await refundCredits(
      creditStore,
      opts.sessionId,
      animateCost,
      "animate_refund",
      `job_refund:${opts.jobId}:animate`,
    ).catch(() => undefined);
    console.error("[fantasyPipeline] animate failed; refunded hold", {
      jobId: opts.jobId,
      sessionId: opts.sessionId,
    });
    return {
      ok: false,
      error: "Animation service temporarily unavailable. Please try again.",
      status: 502,
      creditsCharged: 0,
    };
  }
}

export async function handleRunpodCallback(
  creditStore: CreditStore,
  jobStore: FantasyJobStore,
  payload: RunpodCallbackPayload,
): Promise<{ ok: boolean; action: string; job?: FantasyJob }> {
  // voice_note refunds are owned by handleRoleplayVoiceWebhook — never shadow here.
  if (payload.mode !== "storyboard" && payload.mode !== "animate") {
    return { ok: false, action: "unsupported_mode" };
  }

  const job = await jobStore.get(payload.jobId);
  if (!job) {
    return { ok: false, action: "job_not_found" };
  }

  const failed =
    payload.status === "FAILED" ||
    payload.status === "TIMED_OUT" ||
    payload.status === "CANCELLED" ||
    Boolean(payload.error);

  if (failed) {
    const mode = payload.mode;
    const holdKey =
      mode === "storyboard"
        ? `job_storyboard:${job.id}`
        : `job_animate:${job.id}`;
    const hold = await creditStore.findLedgerByReference(holdKey);
    const amount = hold
      ? Math.abs(hold.deltaCredits)
      : mode === "storyboard"
        ? CREDIT_COSTS.storyboard
        : CREDIT_COSTS.animate;
    await refundCredits(
      creditStore,
      job.sessionId,
      amount,
      "job_refund",
      `job_refund:${job.id}:${mode}`,
    );
    const updated = await jobStore.update(job.id, {
      status: "failed",
      rejectionReason: payload.error ?? payload.status ?? "gpu_failed",
      creditsReserved: Math.max(0, job.creditsReserved - amount),
    });
    return { ok: true, action: "refunded_gpu_fail", job: updated };
  }

  if (payload.mode === "storyboard") {
    const keyframes = payload.output?.keyframes ?? [];
    const preview = payload.output?.preview_voice_cdn_path ?? null;
    const artifacts: FantasySceneArtifact[] = job.scenes.map((s) => {
      const kf = keyframes.find((k) => k.scene_index === s.scene_index);
      return {
        sceneIndex: s.scene_index,
        nodeKey: nodeKeyForScene(s.scene_index),
        keyframeCdnPath: kf?.keyframe_cdn_path ?? null,
        previewVoiceCdnPath: s.scene_index === 1 ? preview : null,
        hlsDirectoryPath: null,
        prefixStemPath: null,
        nameStemPath: null,
        suffixStemPath: null,
      };
    });
    const updated = await jobStore.update(job.id, {
      status: "awaiting_approval",
      sceneArtifacts: artifacts,
    });
    return { ok: true, action: "awaiting_approval", job: updated };
  }

  // animate complete → private episode + nodes + splice cues + name_audio_cache + entitlement
  const rendered = payload.output?.scenes ?? [];
  const artifacts: FantasySceneArtifact[] = job.scenes.map((s) => {
    const r = rendered.find((x) => x.scene_index === s.scene_index);
    const prev = job.sceneArtifacts.find((a) => a.sceneIndex === s.scene_index);
    return {
      sceneIndex: s.scene_index,
      nodeKey: nodeKeyForScene(s.scene_index),
      keyframeCdnPath: prev?.keyframeCdnPath ?? null,
      previewVoiceCdnPath: prev?.previewVoiceCdnPath ?? null,
      hlsDirectoryPath: r?.hls_directory_path ?? null,
      prefixStemPath: r?.prefix_stem_path ?? null,
      nameStemPath: r?.name_stem_path ?? null,
      suffixStemPath: r?.suffix_stem_path ?? null,
    };
  });

  const episodeId = newEpisodeId();
  const nodeIds = artifacts.map((a) => `${episodeId}_${a.nodeKey}`);
  await jobStore.createPrivateEpisode({
    id: episodeId,
    ownerSessionId: job.sessionId,
    isCustom: true,
    published: false,
    title: job.title ?? "Custom Fantasy",
    entryNodeId: nodeIds[0]!,
    nodeIds,
  });

  const nameStem = artifacts.find((a) => a.nameStemPath)?.nameStemPath;
  if (nameStem) {
    await jobStore.upsertNameAudio({
      phoneticKey: job.phoneticKeySnapshot,
      bunnyObjectKey: nameStem,
      source: "qwen3_tts",
    });
  }

  await jobStore.grantEntitlement({
    id: newFantasyJobId(),
    sessionId: job.sessionId,
    productSku: "custom-fantasy-episode",
    episodeId,
    source: "fantasy",
    externalRef: `fantasy_job:${job.id}`,
  });

  const updated = await jobStore.update(job.id, {
    status: "completed",
    episodeId,
    sceneArtifacts: artifacts,
    creditsReserved: 0,
  });

  return { ok: true, action: "completed_private_episode", job: updated };
}

/** Owner isolation helper for custom episode rows. */
export function assertCustomEpisodeOwner(
  episode: EpisodeAccessRow,
  session: SessionAccessContext,
): boolean {
  return canAccessEpisodeNodes(episode, session).allowed;
}
