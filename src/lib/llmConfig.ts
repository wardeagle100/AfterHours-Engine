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

/** Prefer STORYBOARD_LLM_API_KEY, fall back to XAI_API_KEY; trim whitespace. */
export function resolveStoryboardLlmApiKey(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const raw = env.STORYBOARD_LLM_API_KEY || env.XAI_API_KEY || "";
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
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
