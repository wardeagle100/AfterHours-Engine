/**
 * Shared storyboard / roleplay LLM + public site URL helpers.
 * Never return upstream provider JSON/bodies to clients.
 */

export const DEFAULT_LLM_BASE_URL = "https://api.x.ai/v1";
export const DEFAULT_LLM_MODEL = "grok-4.7";

export const CLIENT_SAFE_LLM_ERROR =
  "Storyboard service temporarily unavailable. Please try again.";

export const CLIENT_SAFE_ROLEPLAY_LLM_ERROR =
  "Roleplay service temporarily unavailable. Please try again.";

export const CLIENT_SAFE_LLM_KEY_MISSING_ERROR =
  "Roleplay service temporarily unavailable. Please try again.";

/** True when running on Vercel production or NODE_ENV=production. */
export function isProductionRuntime(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (
    env.VERCEL_ENV === "production" ||
    env.NODE_ENV === "production"
  );
}

/**
 * Prefer STORYBOARD_LLM_API_KEY, fall back to XAI_API_KEY; trim whitespace.
 * Logs which source resolved (never the value).
 */
export function resolveStoryboardLlmApiKey(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const fromStoryboard = env.STORYBOARD_LLM_API_KEY?.trim() ?? "";
  const fromXai = env.XAI_API_KEY?.trim() ?? "";
  if (fromStoryboard.length > 0) {
    return fromStoryboard;
  }
  if (fromXai.length > 0) {
    return fromXai;
  }
  return null;
}

/** Which env var would supply the LLM key (names only). */
export function resolveStoryboardLlmApiKeySource(
  env: NodeJS.ProcessEnv = process.env,
): "STORYBOARD_LLM_API_KEY" | "XAI_API_KEY" | null {
  if ((env.STORYBOARD_LLM_API_KEY ?? "").trim()) {
    return "STORYBOARD_LLM_API_KEY";
  }
  if ((env.XAI_API_KEY ?? "").trim()) {
    return "XAI_API_KEY";
  }
  return null;
}

export function resolveStoryboardLlmBaseUrl(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = (env.STORYBOARD_LLM_BASE_URL ?? DEFAULT_LLM_BASE_URL).trim();
  return raw.replace(/\/$/, "") || DEFAULT_LLM_BASE_URL;
}

export function resolveStoryboardLlmModel(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = (env.STORYBOARD_LLM_MODEL ?? DEFAULT_LLM_MODEL).trim();
  return raw || DEFAULT_LLM_MODEL;
}

/**
 * Permanent prod URL for HMAC webhooks / absolute links.
 * Prefer NEXT_PUBLIC_APP_URL, then APP_URL, then NEXT_PUBLIC_SITE_URL.
 * Never use temporary tunnels as the product URL.
 */
export function resolvePublicAppUrl(
  env: NodeJS.ProcessEnv = process.env,
  fallback = "http://localhost:3000",
): string {
  const raw =
    env.NEXT_PUBLIC_APP_URL ||
    env.APP_URL ||
    env.NEXT_PUBLIC_SITE_URL ||
    fallback;
  return raw.trim().replace(/\/$/, "") || fallback;
}

export class UpstreamLlmError extends Error {
  readonly code = "upstream_llm_error" as const;
  readonly clientMessage: string;
  constructor(
    readonly status: number,
    clientMessage: string,
    readonly serverDetail?: string,
  ) {
    super(clientMessage);
    this.name = "UpstreamLlmError";
    this.clientMessage = clientMessage;
  }
}

/** Log upstream failure server-side; never include body in thrown client message. */
export async function assertOkLlmResponse(
  res: Response,
  clientMessage: string,
  logLabel: string,
): Promise<void> {
  if (res.ok) return;
  let bodyText = "";
  try {
    bodyText = await res.text();
  } catch {
    bodyText = "";
  }
  // Truncate for logs; never rethrow body to callers that surface to clients.
  const snippet = bodyText.slice(0, 500);
  console.error(`[${logLabel}] upstream ${res.status}`, {
    status: res.status,
    bodySnippet: snippet,
  });
  throw new UpstreamLlmError(res.status, clientMessage, snippet);
}

/** Map any thrown LLM/provider error to a clean client string. */
export function clientSafeLlmError(
  err: unknown,
  fallback: string = CLIENT_SAFE_LLM_ERROR,
): string {
  if (err instanceof UpstreamLlmError) {
    return err.clientMessage;
  }
  // Never forward raw Error.message — it may contain upstream JSON.
  return fallback;
}
