/**
 * Shared storyboard / roleplay LLM + public site URL helpers.
 * Never return upstream provider JSON/bodies to clients.
 */

export const DEFAULT_LLM_BASE_URL = "https://api.x.ai/v1";
export const DEFAULT_LLM_MODEL = "grok-4.7";
export const DEFAULT_LLM_REASONING_EFFORT = "low";

export const CLIENT_SAFE_LLM_ERROR =
  "Storyboard service temporarily unavailable. Please try again.";

export const CLIENT_SAFE_ROLEPLAY_LLM_ERROR =
  "Roleplay service temporarily unavailable. Please try again.";

export const CLIENT_SAFE_LLM_KEY_MISSING_ERROR =
  "Roleplay service temporarily unavailable. Please try again.";

export type LlmKeySource = "STORYBOARD_LLM_API_KEY" | "XAI_API_KEY";

export type LlmReasoningEffort = "low" | "medium" | "high" | "xhigh";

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
 * Strip BOM, wrapping quotes, and accidental "Bearer " prefixes from pasted keys.
 * Never log the returned value.
 */
export function sanitizeLlmApiKey(raw: string): string {
  let value = raw.replace(/^\uFEFF/, "").trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  if (/^Bearer\s+/i.test(value)) {
    value = value.replace(/^Bearer\s+/i, "").trim();
  }
  return value;
}

/** Safe key metadata for server logs (never the secret). */
export function describeLlmApiKeyShape(apiKey: string): {
  length: number;
  prefixKind: "xai" | "sk" | "other";
} {
  const length = apiKey.length;
  let prefixKind: "xai" | "sk" | "other" = "other";
  if (/^xai-/i.test(apiKey)) prefixKind = "xai";
  else if (/^sk-/i.test(apiKey)) prefixKind = "sk";
  return { length, prefixKind };
}

/**
 * Prefer STORYBOARD_LLM_API_KEY, fall back to XAI_API_KEY; sanitize paste artifacts.
 * Logs which source resolved (never the value).
 */
export function resolveStoryboardLlmApiKey(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const fromStoryboard = sanitizeLlmApiKey(env.STORYBOARD_LLM_API_KEY ?? "");
  const fromXai = sanitizeLlmApiKey(env.XAI_API_KEY ?? "");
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
): LlmKeySource | null {
  if (sanitizeLlmApiKey(env.STORYBOARD_LLM_API_KEY ?? "").length > 0) {
    return "STORYBOARD_LLM_API_KEY";
  }
  if (sanitizeLlmApiKey(env.XAI_API_KEY ?? "").length > 0) {
    return "XAI_API_KEY";
  }
  return null;
}

/** Alternate key when preferred source fails auth (same sanitize rules). */
export function resolveAlternateLlmApiKey(
  preferredSource: LlmKeySource | null,
  env: NodeJS.ProcessEnv = process.env,
): { key: string; source: LlmKeySource } | null {
  if (preferredSource === "STORYBOARD_LLM_API_KEY") {
    const key = sanitizeLlmApiKey(env.XAI_API_KEY ?? "");
    if (key.length > 0 && key !== sanitizeLlmApiKey(env.STORYBOARD_LLM_API_KEY ?? "")) {
      return { key, source: "XAI_API_KEY" };
    }
  }
  if (preferredSource === "XAI_API_KEY") {
    const key = sanitizeLlmApiKey(env.STORYBOARD_LLM_API_KEY ?? "");
    if (key.length > 0 && key !== sanitizeLlmApiKey(env.XAI_API_KEY ?? "")) {
      return { key, source: "STORYBOARD_LLM_API_KEY" };
    }
  }
  return null;
}

export function resolveStoryboardLlmBaseUrl(
  env: NodeJS.ProcessEnv = process.env,
): string {
  let raw = (env.STORYBOARD_LLM_BASE_URL ?? DEFAULT_LLM_BASE_URL).trim();
  raw = raw.replace(/\/+$/, "");
  raw = raw.replace(/\/chat\/completions$/i, "");
  if (raw === "https://api.x.ai" || raw === "http://api.x.ai") {
    raw = `${raw}/v1`;
  }
  return raw || DEFAULT_LLM_BASE_URL;
}

export function resolveStoryboardLlmModel(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = (env.STORYBOARD_LLM_MODEL ?? DEFAULT_LLM_MODEL).trim();
  return raw || DEFAULT_LLM_MODEL;
}

export function resolveStoryboardLlmReasoningEffort(
  env: NodeJS.ProcessEnv = process.env,
): LlmReasoningEffort {
  const raw = (env.STORYBOARD_LLM_REASONING_EFFORT ?? DEFAULT_LLM_REASONING_EFFORT)
    .trim()
    .toLowerCase();
  if (raw === "low" || raw === "medium" || raw === "high" || raw === "xhigh") {
    return raw;
  }
  return DEFAULT_LLM_REASONING_EFFORT;
}

/**
 * Permanent prod URL for HMAC webhooks / absolute links.
 * Prefer NEXT_PUBLIC_APP_URL, then APP_URL, then NEXT_PUBLIC_SITE_URL.
 * Never use temporary tunnels as the product URL.
 */
function normalizeAbsoluteHttpUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let value = raw.trim().replace(/\/$/, "");
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) {
    value = `https://${value}`;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export function resolvePublicAppUrl(
  env: NodeJS.ProcessEnv = process.env,
  fallback = "http://localhost:3000",
): string {
  const candidates = [
    env.NEXT_PUBLIC_APP_URL,
    env.APP_URL,
    env.NEXT_PUBLIC_SITE_URL,
    env.VERCEL_URL,
    env.VERCEL_PROJECT_PRODUCTION_URL,
  ];
  for (const candidate of candidates) {
    const normalized = normalizeAbsoluteHttpUrl(candidate);
    if (normalized) return normalized;
  }
  return fallback;
}

/** Prefer an absolute origin from the incoming request when env URLs are invalid. */
export function resolveRequestOrigin(request: Request): string | null {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = (forwardedHost || request.headers.get("host") || "").split(",")[0]?.trim();
  if (!host) return null;
  const proto = (
    request.headers.get("x-forwarded-proto") ||
    (host.includes("localhost") ? "http" : "https")
  )
    .split(",")[0]
    ?.trim();
  return normalizeAbsoluteHttpUrl(`${proto}://${host}`);
}

export class UpstreamLlmError extends Error {
  readonly code = "upstream_llm_error" as const;
  readonly clientMessage: string;
  constructor(
    readonly status: number,
    clientMessage: string,
    readonly serverDetail?: string,
    readonly errorType?: string | null,
  ) {
    super(clientMessage);
    this.name = "UpstreamLlmError";
    this.clientMessage = clientMessage;
  }
}

/** Parse xAI/OpenAI-style error JSON for status logs (no secrets). */
export function extractUpstreamErrorType(bodyText: string): string | null {
  if (!bodyText) return null;
  try {
    const parsed = JSON.parse(bodyText) as {
      code?: unknown;
      error?: unknown;
      type?: unknown;
    };
    if (typeof parsed.code === "string" && parsed.code.trim()) {
      return parsed.code.trim().slice(0, 80);
    }
    if (typeof parsed.type === "string" && parsed.type.trim()) {
      return parsed.type.trim().slice(0, 80);
    }
    if (parsed.error && typeof parsed.error === "object") {
      const nested = parsed.error as { code?: unknown; type?: unknown; message?: unknown };
      if (typeof nested.code === "string" && nested.code.trim()) {
        return nested.code.trim().slice(0, 80);
      }
      if (typeof nested.type === "string" && nested.type.trim()) {
        return nested.type.trim().slice(0, 80);
      }
    }
    if (typeof parsed.error === "string" && parsed.error.trim()) {
      // Short human label only — never include key material.
      return parsed.error.trim().slice(0, 80);
    }
  } catch {
    return null;
  }
  return null;
}

export function isIncorrectApiKeyUpstream(err: unknown): boolean {
  if (!(err instanceof UpstreamLlmError)) return false;
  if (err.status !== 400 && err.status !== 401) return false;
  const detail = `${err.errorType ?? ""} ${err.serverDetail ?? ""}`.toLowerCase();
  return (
    detail.includes("incorrect api key") ||
    detail.includes("invalid api key") ||
    detail.includes("invalid_api_key") ||
    detail.includes("unauthorized")
  );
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
  const errorType = extractUpstreamErrorType(bodyText);
  // Keep a short serverDetail for retry classification; do not rethrow to clients.
  const snippet = bodyText.slice(0, 240);
  console.error(`[${logLabel}] upstream ${res.status}`, {
    status: res.status,
    errorType,
  });
  throw new UpstreamLlmError(res.status, clientMessage, snippet, errorType);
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

export type ChatCompletionMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/** Normalize OpenAI-compatible message.content (string | parts | object). */
export function extractChatCompletionContent(raw: unknown): string {
  if (typeof raw === "string") {
    return raw.trim();
  }
  if (Array.isArray(raw)) {
    return raw
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object") {
          const record = part as { text?: unknown; content?: unknown };
          if (typeof record.text === "string") return record.text;
          if (typeof record.content === "string") return record.content;
        }
        return "";
      })
      .join("")
      .trim();
  }
  if (raw && typeof raw === "object") {
    // Some gateways already decode json_schema into an object.
    try {
      return JSON.stringify(raw);
    } catch {
      return "";
    }
  }
  return "";
}

function contentTypeOf(raw: unknown): string {
  if (raw === null) return "null";
  if (Array.isArray(raw)) return "array";
  return typeof raw;
}

export type ChatCompletionRequest = {
  messages: ChatCompletionMessage[];
  temperature?: number;
  responseFormat?: Record<string, unknown>;
  logLabel: string;
  clientMessage: string;
  env?: NodeJS.ProcessEnv;
};

/**
 * POST /chat/completions against STORYBOARD_LLM_* || XAI_* config.
 * On incorrect-api-key from the preferred key, retry once with the alternate key
 * when both env vars are set to different values.
 */
export async function postStoryboardChatCompletion(
  req: ChatCompletionRequest,
): Promise<{
  content: string;
  keySource: LlmKeySource;
  model: string;
  baseUrl: string;
}> {
  const env = req.env ?? process.env;
  const baseUrl = resolveStoryboardLlmBaseUrl(env);
  const model = resolveStoryboardLlmModel(env);
  const reasoningEffort = resolveStoryboardLlmReasoningEffort(env);
  const preferredSource = resolveStoryboardLlmApiKeySource(env);
  const preferredKey = resolveStoryboardLlmApiKey(env);

  if (!preferredKey || !preferredSource) {
    console.error(`[${req.logLabel}] LLM API key missing`, {
      checked: ["STORYBOARD_LLM_API_KEY", "XAI_API_KEY"],
      production: isProductionRuntime(env),
      baseUrl,
      model,
    });
    throw new UpstreamLlmError(
      503,
      req.clientMessage,
      "missing STORYBOARD_LLM_API_KEY and XAI_API_KEY",
      "missing_api_key",
    );
  }

  const body: Record<string, unknown> = {
    model,
    temperature: req.temperature ?? 0.7,
    reasoning_effort: reasoningEffort,
    messages: req.messages,
  };
  if (req.responseFormat) {
    body.response_format = req.responseFormat;
  }

  async function once(
    apiKey: string,
    keySource: LlmKeySource,
  ): Promise<{ content: string; keySource: LlmKeySource; model: string; baseUrl: string }> {
    console.info(`[${req.logLabel}] calling LLM`, {
      keySource,
      keyShape: describeLlmApiKeyShape(apiKey),
      baseUrl,
      model,
      reasoningEffort,
    });
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : "Error";
      console.error(`[${req.logLabel}] LLM fetch failed`, {
        errorName: name,
        baseUrl,
        model,
        keySource,
      });
      throw new UpstreamLlmError(
        502,
        req.clientMessage,
        `fetch_failed:${name}`,
        "fetch_failed",
      );
    }
    await assertOkLlmResponse(res, req.clientMessage, req.logLabel);
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = extractChatCompletionContent(
      data.choices?.[0]?.message?.content,
    );
    if (!content) {
      console.error(`[${req.logLabel}] empty LLM content`, {
        status: res.status,
        keySource,
        model,
        contentType: contentTypeOf(data.choices?.[0]?.message?.content),
      });
      throw new UpstreamLlmError(
        502,
        req.clientMessage,
        "empty_completion_content",
        "empty_content",
      );
    }
    return { content, keySource, model, baseUrl };
  }

  try {
    return await once(preferredKey, preferredSource);
  } catch (err) {
    if (!isIncorrectApiKeyUpstream(err)) throw err;
    const alternate = resolveAlternateLlmApiKey(preferredSource, env);
    if (!alternate) throw err;
    console.warn(`[${req.logLabel}] preferred key rejected; retrying alternate`, {
      from: preferredSource,
      to: alternate.source,
      upstreamStatus: err instanceof UpstreamLlmError ? err.status : null,
      errorType: err instanceof UpstreamLlmError ? err.errorType : null,
    });
    return await once(alternate.key, alternate.source);
  }
}
