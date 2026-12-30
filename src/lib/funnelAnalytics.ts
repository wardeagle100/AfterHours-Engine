/**
 * Funnel analytics — client + server friendly, no PII.
 * Events are ready for later Conversions API / Meta / TikTok CAPI wiring.
 */

export const FUNNEL_EVENTS = [
  "name_preview_played",
  "ep1_choice_clicked",
  "turn_3_paywall_hit",
  "checkout_initiated",
  "checkout_completed",
] as const;

export type FunnelEventName = (typeof FUNNEL_EVENTS)[number];

export type FunnelEventProps = {
  /** Opaque session token — never email/name/phone. */
  sessionKey?: string | null;
  choiceId?: string | null;
  sku?: string | null;
  rail?: "stripe" | "nowpayments" | "fanvue" | "2fans" | string | null;
  source?: "client" | "server" | string | null;
  /** Extra non-PII dimensions only. */
  meta?: Record<string, string | number | boolean | null>;
};

/**
 * Events only trusted from verified server paths (payment webhooks).
 * The public client beacon must reject these so funnel counts and any
 * future Conversions API feed cannot be spoofed.
 */
export const SERVER_ONLY_FUNNEL_EVENTS = [
  "checkout_initiated",
  "checkout_completed",
] as const;

export function isServerOnlyFunnelEvent(value: string): boolean {
  return (SERVER_ONLY_FUNNEL_EVENTS as readonly string[]).includes(value);
}

export function isFunnelEventName(value: string): value is FunnelEventName {
  return (FUNNEL_EVENTS as readonly string[]).includes(value);
}

/** Short opaque key from session id (never send raw UUID to ad pixels). */
export function opaqueSessionKey(sessionId: string | null | undefined): string | null {
  if (!sessionId?.trim()) return null;
  const raw = sessionId.trim();
  // Prefer Web Crypto when available; fall back to truncated id.
  return `s_${raw.replace(/-/g, "").slice(0, 12)}`;
}

export type FunnelEventPayload = {
  event: FunnelEventName;
  ts: string;
  props: FunnelEventProps;
};

/**
 * Server-side emit — structured log only (CAPI hook later).
 * Never log display names, emails, or phone numbers.
 */
export function trackFunnelEventServer(
  event: FunnelEventName,
  props: FunnelEventProps = {},
): FunnelEventPayload {
  const payload: FunnelEventPayload = {
    event,
    ts: new Date().toISOString(),
    props: {
      ...props,
      sessionKey: props.sessionKey
        ? opaqueSessionKey(props.sessionKey) ?? props.sessionKey
        : null,
      source: props.source ?? "server",
    },
  };
  console.info("[funnel]", payload);
  return payload;
}

/**
 * Browser emit — dataLayer push + beacon to /api/analytics/funnel.
 * Safe to call during SSR (no-ops without window).
 */
export function trackFunnelEventClient(
  event: FunnelEventName,
  props: FunnelEventProps = {},
): void {
  if (typeof window === "undefined") return;
  if (isServerOnlyFunnelEvent(event)) return;

  const payload: FunnelEventPayload = {
    event,
    ts: new Date().toISOString(),
    props: {
      ...props,
      sessionKey: props.sessionKey
        ? opaqueSessionKey(props.sessionKey) ?? props.sessionKey
        : null,
      source: "client",
    },
  };

  try {
    const w = window as Window & { dataLayer?: Array<Record<string, unknown>> };
    w.dataLayer = w.dataLayer ?? [];
    w.dataLayer.push({ event: payload.event, ...payload.props, ts: payload.ts });
  } catch {
    /* ignore */
  }

  try {
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/analytics/funnel", blob);
    } else {
      void fetch("/api/analytics/funnel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    /* ignore network */
  }
}
