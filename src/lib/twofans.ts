/**
 * 2fans (Dropfans) external API client + config.
 * Spec: https://2fans.io/developers/openapi.json
 *
 * Secrets are read from process.env at call time and never logged.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { siteConfig } from "@/config/siteConfig";

export const TWOFANS_API_BASE = "https://2fans.io/api/external/v1";
export const TWOFANS_REPLAY_WINDOW_SECONDS = 300;

export type TwoFansOrderStatus = "paid" | "refunded" | "charged_back";

/** Order as returned by GET /orders (fields we rely on). */
export type TwoFansOrder = {
  orderId: string;
  productId: string | null;
  externalRef: string | null;
  status: TwoFansOrderStatus | string;
  amountCents: number | null;
  paidAt: string | null;
};

export type TwoFansConfig = {
  apiKey: string | null;
  dropProductId: string | null;
  buyUrl: string | null;
  webhookSecret: string | null;
  unlockTurns: number;
};

export function getTwoFansConfig(
  env: Record<string, string | undefined> = process.env,
): TwoFansConfig {
  const clean = (v: string | undefined) => {
    const t = v?.trim();
    return t ? t : null;
  };
  const turnsRaw = Number.parseInt(env.TWOFANS_UNLOCK_TURNS ?? "", 10);
  return {
    apiKey: clean(env.TWOFANS_API_KEY),
    dropProductId: clean(env.TWOFANS_DROP_PRODUCT_ID),
    buyUrl: clean(env.TWOFANS_BUY_URL),
    webhookSecret: clean(env.TWOFANS_WEBHOOK_SECRET),
    unlockTurns:
      Number.isFinite(turnsRaw) && turnsRaw > 0
        ? turnsRaw
        : siteConfig.roleplay.paidUnlockTurns,
  };
}

/** `${TWOFANS_BUY_URL}?m=${externalRef}` (appends with & if a query exists). */
export function buildTwoFansCheckoutUrl(
  buyUrl: string,
  externalRef: string,
): string {
  const sep = buyUrl.includes("?") ? "&" : "?";
  return `${buyUrl}${sep}m=${externalRef}`;
}

export function isPaidOrder(order: TwoFansOrder): boolean {
  return order.status === "paid";
}

export function isRefundedOrder(order: TwoFansOrder): boolean {
  return order.status === "refunded" || order.status === "charged_back";
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

export function parseTwoFansOrder(raw: unknown): TwoFansOrder | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const orderId = str(o.orderId);
  if (!orderId) return null;
  return {
    orderId,
    productId: str(o.productId),
    externalRef: str(o.externalRef),
    status: str(o.status) ?? "unknown",
    amountCents: typeof o.amountCents === "number" ? o.amountCents : null,
    paidAt: str(o.paidAt),
  };
}

export type FetchOrdersResult =
  | { ok: true; orders: TwoFansOrder[] }
  | {
      ok: false;
      error: "not_configured" | "upstream_auth" | "upstream_error";
      status?: number;
    };

/**
 * GET /orders?externalRef=...&productId=... (Bearer API key).
 * Auth failures are surfaced separately so a revoked/misconfigured key is
 * distinguishable from "buyer has not paid yet".
 */
export async function fetchOrdersByExternalRef(
  externalRef: string,
  opts: {
    config?: TwoFansConfig;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<FetchOrdersResult> {
  const config = opts.config ?? getTwoFansConfig();
  if (!config.apiKey || !config.dropProductId) {
    return { ok: false, error: "not_configured" };
  }
  const url = new URL(`${TWOFANS_API_BASE}/orders`);
  url.searchParams.set("externalRef", externalRef);
  url.searchParams.set("productId", config.dropProductId);
  url.searchParams.set("limit", "100");

  const doFetch = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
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
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return { ok: false, error: "upstream_error", status: res.status };
  }
  const list = Array.isArray(json)
    ? json
    : json && typeof json === "object"
      ? ((json as Record<string, unknown>).orders ??
        (json as Record<string, unknown>).data ??
        (json as Record<string, unknown>).items)
      : null;
  if (!Array.isArray(list)) {
    return { ok: false, error: "upstream_error", status: res.status };
  }
  const orders = list
    .map(parseTwoFansOrder)
    .filter((o): o is TwoFansOrder => o !== null);
  return { ok: true, orders };
}

export type SignatureCheck =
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
 * 2fans-Signature: `t=<unix_seconds>,v1=<hex_hmac_sha256>`
 * HMAC-SHA256(secret, `${t}.${rawBody}`) over the exact raw bytes received.
 * Multiple `v1` values are accepted (secret rotation); any match passes.
 */
export function verifyTwoFansSignature(
  rawBody: Buffer | string,
  header: string | null | undefined,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  toleranceSeconds: number = TWOFANS_REPLAY_WINDOW_SECONDS,
): SignatureCheck {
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
    if (provided.length === expected.length && timingSafeEqual(provided, expected)) {
      return { ok: true, timestamp };
    }
  }
  return { ok: false, reason: "bad_signature" };
}

/** Test/support helper: build a valid header for a body. */
export function signTwoFansPayload(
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
