import { createHmac, timingSafeEqual } from "crypto";

export type RunpodWebhookMode = "storyboard" | "animate" | "voice_note";

/**
 * HMAC-SHA256(`${jobId}:${mode}`, RUNPOD_WEBHOOK_SECRET) for callback query `sig`.
 * Modes: storyboard | animate | voice_note (Intertwined Roleplay).
 */
export function signRunpodWebhook(
  jobId: string,
  mode: RunpodWebhookMode | string,
  secret: string,
): string {
  return createHmac("sha256", secret)
    .update(`${jobId}:${mode}`)
    .digest("hex");
}

export function verifyRunpodWebhookSig(
  jobId: string,
  mode: RunpodWebhookMode | string,
  sig: string | null | undefined,
  secret = process.env.RUNPOD_WEBHOOK_SECRET,
): boolean {
  if (!secret || !sig) {
    return false;
  }
  const expected = signRunpodWebhook(jobId, mode, secret);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig.trim(), "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/** Build RunPod /run webhook URL with HMAC `sig` query param. */
export function buildRunpodWebhookUrl(opts: {
  baseUrl: string;
  jobId: string;
  mode: RunpodWebhookMode;
  secret: string;
}): string {
  const root = opts.baseUrl.replace(/\/$/, "");
  const sig = signRunpodWebhook(opts.jobId, opts.mode, opts.secret);
  const url = new URL(`${root}/api/webhooks/runpod`);
  url.searchParams.set("jobId", opts.jobId);
  url.searchParams.set("mode", opts.mode);
  url.searchParams.set("sig", sig);
  return url.toString();
}

export type RunpodRunPayload = {
  input: Record<string, unknown>;
  webhook: string;
};

export function buildRunpodRunBody(
  input: Record<string, unknown>,
  webhookUrl: string,
): RunpodRunPayload {
  return { input, webhook: webhookUrl };
}
