import { NextResponse } from "next/server";
import { handleRunpodCallback } from "@/lib/fantasyPipeline";
import {
  getScaffoldCreditStore,
  getScaffoldFantasyJobStore,
} from "@/lib/fantasyStoreSingleton";
import {
  verifyRunpodWebhookSig,
  type RunpodWebhookMode,
} from "@/lib/runpodWebhook";

/**
 * RunPod serverless webhook callback.
 * Query: jobId, mode, sig — sig = HMAC-SHA256(`${jobId}:${mode}`, RUNPOD_WEBHOOK_SECRET)
 *
 * - fail/timeout → refund reserved credits
 * - storyboard complete → awaiting_approval
 * - animate complete → private episode + nodes + splice stems + name_audio_cache + entitlement
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const jobId = url.searchParams.get("jobId");
  const mode = url.searchParams.get("mode") as RunpodWebhookMode | null;
  const sig = url.searchParams.get("sig");

  if (!jobId || !mode || (mode !== "storyboard" && mode !== "animate")) {
    return NextResponse.json(
      { ok: false, error: "missing_query" },
      { status: 400 },
    );
  }

  if (!verifyRunpodWebhookSig(jobId, mode, sig)) {
    return NextResponse.json(
      { ok: false, error: "invalid_signature" },
      { status: 401 },
    );
  }

  let body: {
    status?: string;
    error?: string;
    output?: Record<string, unknown>;
  } = {};
  try {
    const text = await request.text();
    if (text) {
      body = JSON.parse(text) as typeof body;
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 },
    );
  }

  const result = await handleRunpodCallback(
    getScaffoldCreditStore(),
    getScaffoldFantasyJobStore(),
    {
      jobId,
      mode,
      status: body.status,
      error: body.error,
      output: body.output as Parameters<
        typeof handleRunpodCallback
      >[2]["output"],
    },
  );

  if (!result.ok && result.action === "job_not_found") {
    return NextResponse.json(
      { ok: false, error: "job_not_found" },
      { status: 404 },
    );
  }

  return NextResponse.json({
    ok: true,
    action: result.action,
    jobId,
    status: result.job?.status ?? null,
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const jobId = url.searchParams.get("jobId") ?? "probe";
  const mode = url.searchParams.get("mode") ?? "storyboard";
  const sig = url.searchParams.get("sig");
  const valid = verifyRunpodWebhookSig(jobId, mode, sig);
  return NextResponse.json({
    ok: true,
    probe: true,
    signatureValid: valid,
    message: "runpod webhook endpoint ready",
  });
}
