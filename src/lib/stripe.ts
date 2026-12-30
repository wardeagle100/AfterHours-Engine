/**
 * Stripe Checkout + webhook signature verification (zero external SDK).
 *
 * Supports recurring monthly membership ("Become More Than Friends" — $12.99/mo)
 * with either an explicit STRIPE_PRICE_ID_MONTHLY or zero-setup inline price_data.
 * Secrets are read at call time and never logged.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { siteConfig } from "@/config/siteConfig";

export const STRIPE_API_BASE = "https://api.stripe.com/v1";
export const STRIPE_REPLAY_WINDOW_SECONDS = 300;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuidSessionId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

export type StripeConfig = {
  secretKey: string | null;
  webhookSecret: string | null;
  priceIdMonthly: string | null;
  monthlyPriceCents: number;
  monthlyTurns: number;
};

export function getStripeConfig(
  env: Record<string, string | undefined> = process.env,
): StripeConfig {
  const clean = (v: string | undefined) => {
    const t = v?.trim();
    return t ? t : null;
  };
  const turnsRaw = Number.parseInt(env.STRIPE_MONTHLY_TURNS ?? "", 10);
  return {
    secretKey: clean(env.STRIPE_SECRET_KEY),
    webhookSecret: clean(env.STRIPE_WEBHOOK_SECRET),
    priceIdMonthly: clean(env.STRIPE_PRICE_ID_MONTHLY),
    monthlyPriceCents: Math.round(siteConfig.payments.stripe.priceUsd * 100),
    monthlyTurns:
      Number.isFinite(turnsRaw) && turnsRaw > 0
        ? turnsRaw
        : siteConfig.payments.stripe.monthlyTurns,
  };
}

export type CreateCheckoutResult =
  | { ok: true; id: string; url: string }
  | {
      ok: false;
      error: "not_configured" | "upstream_auth" | "upstream_error";
      status?: number;
    };

/**
 * Create a hosted Stripe Checkout Session for the $12.99/mo "Become More Than
 * Friends" subscription, binding `sessionId` to both Checkout and Subscription
 * metadata so webhooks and instant return verification map back deterministically.
 */
export async function createStripeCheckoutSession(opts: {
  sessionId: string;
  origin: string;
  config?: StripeConfig;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<CreateCheckoutResult> {
  const config = opts.config ?? getStripeConfig();
  if (!config.secretKey) {
    return { ok: false, error: "not_configured" };
  }

  const baseOrigin = opts.origin.replace(/\/$/, "");
  const params = new URLSearchParams();
  params.set("mode", "subscription");
  params.set("client_reference_id", opts.sessionId);
  params.set("metadata[session_id]", opts.sessionId);
  params.set("metadata[sku]", siteConfig.payments.stripe.sku);
  params.set("subscription_data[metadata][session_id]", opts.sessionId);
  params.set("subscription_data[metadata][sku]", siteConfig.payments.stripe.sku);
  params.set(
    "success_url",
    `${baseOrigin}/?stripe_checkout={CHECKOUT_SESSION_ID}`,
  );
  params.set("cancel_url", `${baseOrigin}/`);
  params.set("allow_promotion_codes", "true");
  params.set("line_items[0][quantity]", "1");

  if (config.priceIdMonthly) {
    params.set("line_items[0][price]", config.priceIdMonthly);
  } else {
    params.set("line_items[0][price_data][currency]", "usd");
    params.set(
      "line_items[0][price_data][unit_amount]",
      String(config.monthlyPriceCents),
    );
    params.set("line_items[0][price_data][recurring][interval]", "month");
    params.set(
      "line_items[0][price_data][product_data][name]",
      "Hush 412 — Become More Than Friends (Room 412 Key)",
    );
    params.set(
      "line_items[0][price_data][product_data][description]",
      `Full Episode 1 access + ${config.monthlyTurns} monthly Room 412 Phone messages & voice notes with Elena. Cancel anytime.`,
    );
  }

  const doFetch = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${STRIPE_API_BASE}/checkout/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: params.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    });
  } catch {
    return { ok: false, error: "upstream_error" };
  }

  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: "upstream_auth", status: res.status };
  }
  if (!res.ok) {
    return { ok: false, error: "upstream_error", status: res.status };
  }

  let json: Record<string, unknown>;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "upstream_error", status: res.status };
  }

  const id = typeof json.id === "string" ? json.id : null;
  const url = typeof json.url === "string" ? json.url : null;
  if (!id || !url) {
    return { ok: false, error: "upstream_error", status: res.status };
  }
  return { ok: true, id, url };
}

export type StripeCheckoutSessionSummary = {
  id: string;
  status: string | null;
  paymentStatus: string | null;
  sessionId: string | null;
  customerId: string | null;
  subscriptionId: string | null;
  amountTotal: number | null;
};

export type FetchCheckoutResult =
  | { ok: true; checkout: StripeCheckoutSessionSummary }
  | {
      ok: false;
      error: "not_configured" | "upstream_auth" | "upstream_error";
      status?: number;
    };

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

export function parseStripeCheckoutSession(
  raw: unknown,
): StripeCheckoutSessionSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = str(o.id);
  if (!id) return null;
  const meta =
    o.metadata && typeof o.metadata === "object"
      ? (o.metadata as Record<string, unknown>)
      : null;
  const sessionId =
    str(meta?.session_id) ?? str(o.client_reference_id);
  const customerId =
    typeof o.customer === "string"
      ? o.customer
      : o.customer && typeof o.customer === "object"
        ? str((o.customer as Record<string, unknown>).id)
        : null;
  const subscriptionId =
    typeof o.subscription === "string"
      ? o.subscription
      : o.subscription && typeof o.subscription === "object"
        ? str((o.subscription as Record<string, unknown>).id)
        : null;

  return {
    id,
    status: str(o.status),
    paymentStatus: str(o.payment_status),
    sessionId,
    customerId,
    subscriptionId,
    amountTotal: typeof o.amount_total === "number" ? o.amount_total : null,
  };
}

/** Retrieve a Stripe Checkout Session by `cs_...` ID to confirm paid status. */
export async function fetchStripeCheckoutSession(
  checkoutSessionId: string,
  opts: {
    config?: StripeConfig;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<FetchCheckoutResult> {
  const config = opts.config ?? getStripeConfig();
  if (!config.secretKey) {
    return { ok: false, error: "not_configured" };
  }
  if (!/^cs_[A-Za-z0-9_]+$/.test(checkoutSessionId)) {
    return { ok: false, error: "upstream_error", status: 400 };
  }

  const doFetch = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(
      `${STRIPE_API_BASE}/checkout/sessions/${encodeURIComponent(checkoutSessionId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${config.secretKey}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
      },
    );
  } catch {
    return { ok: false, error: "upstream_error" };
  }

  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: "upstream_auth", status: res.status };
  }
  if (!res.ok) {
    return { ok: false, error: "upstream_error", status: res.status };
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return { ok: false, error: "upstream_error", status: res.status };
  }

  const checkout = parseStripeCheckoutSession(json);
  if (!checkout) {
    return { ok: false, error: "upstream_error", status: res.status };
  }
  return { ok: true, checkout };
}

export type StripeSignatureCheck =
  | { ok: true; timestamp: number }
  | {
      ok: false;
      reason:
        | "missing_header"
        | "malformed_header"
        | "stale_timestamp"
        | "bad_signature";
    };

/**
 * Stripe-Signature: `t=<unix_seconds>,v1=<hex_hmac_sha256>`
 * HMAC-SHA256(secret, `${t}.${rawBody}`) over exact raw bytes.
 */
export function verifyStripeSignature(
  rawBody: Buffer | string,
  header: string | null | undefined,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  toleranceSeconds: number = STRIPE_REPLAY_WINDOW_SECONDS,
): StripeSignatureCheck {
  if (!header) return { ok: false, reason: "missing_header" };

  let t: string | null = null;
  const candidates: string[] = [];
  for (const part of header.split(",")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === "t") t = value;
    else if (key === "v1") candidates.push(value);
  }
  if (!t || !/^\d{1,12}$/.test(t) || candidates.length === 0) {
    return { ok: false, reason: "malformed_header" };
  }
  const timestamp = Number.parseInt(t, 10);
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return { ok: false, reason: "stale_timestamp" };
  }

  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");
  const expected = createHmac("sha256", secret)
    .update(Buffer.concat([Buffer.from(`${t}.`, "utf8"), body]))
    .digest();

  for (const hex of candidates) {
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) continue;
    const provided = Buffer.from(hex, "hex");
    if (
      provided.length === expected.length &&
      timingSafeEqual(provided, expected)
    ) {
      return { ok: true, timestamp };
    }
  }
  return { ok: false, reason: "bad_signature" };
}

export function signStripePayload(
  rawBody: Buffer | string,
  secret: string,
  timestamp: number = Math.floor(Date.now() / 1000),
): string {
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");
  const digest = createHmac("sha256", secret)
    .update(Buffer.concat([Buffer.from(`${timestamp}.`, "utf8"), body]))
    .digest("hex");
  return `t=${timestamp},v1=${digest}`;
}
