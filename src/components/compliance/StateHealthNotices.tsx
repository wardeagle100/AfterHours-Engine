"use client";

import { isTxHealthWarningsEnabled } from "@/config/compliance";
import {
  AL_WARNINGS,
  SAMHSA_FOOTER,
  TX_WARNINGS,
} from "@/config/healthNotices";
import { useViewerGeo } from "@/lib/geoContext";

/** 14pt ≈ 18.67px; use 19px to meet statutory minimum conspicuously. */
const NOTICE_FONT_PX = 19;

function normalizeState(region?: string | null): string {
  return (region ?? "").toUpperCase().replace(/^US-/, "");
}

export type NoticePlan = {
  alLanding: boolean;
  txLanding: boolean;
  samhsa: boolean;
};

/**
 * Which statutory notices a visitor must see. Non-regulated visitors see none
 * (the same copy lives in the Terms / AI & 2257 drawers for everyone).
 * AL HB164: three warnings on landing + SAMHSA on every page.
 * TX: warnings behind NEXT_PUBLIC_ENABLE_TX_HEALTH_WARNINGS (default off).
 * Other regulated US states keep the SAMHSA footer (hard lock).
 */
export function planNotices(input: {
  country?: string | null;
  region?: string | null;
  regulated: boolean;
  isLandingPage?: boolean;
  forceSamhsa?: boolean;
}): NoticePlan {
  if (!input.regulated && !input.forceSamhsa) {
    return { alLanding: false, txLanding: false, samhsa: false };
  }
  const state = normalizeState(input.region);
  const isUs = (input.country ?? "US").toUpperCase() === "US";
  const txOn = isTxHealthWarningsEnabled();
  return {
    alLanding: Boolean(input.isLandingPage) && state === "AL",
    txLanding: Boolean(input.isLandingPage) && state === "TX" && txOn,
    samhsa:
      Boolean(input.forceSamhsa) ||
      state === "AL" ||
      (state === "TX" && txOn) ||
      (isUs && input.regulated),
  };
}

const noticeStyle = { fontSize: `${NOTICE_FONT_PX}px` } as const;

function Warnings({ lines }: { lines: readonly string[] }) {
  return (
    <>
      {lines.map((text) => (
        <p key={text} className="leading-snug">
          {text}
        </p>
      ))}
    </>
  );
}

/** SAMHSA helpline block (statutory copy, 19px). */
export function SamhsaHelplineNotice() {
  return (
    <div className="space-y-1.5 text-[rgba(244,236,228,0.82)]" style={noticeStyle}>
      <Warnings lines={SAMHSA_FOOTER} />
    </div>
  );
}

/**
 * Regulated-geo notices. On the mainstream non-explicit romantic companion,
 * statutory adult-pornography banners stay off unless explicitly enabled via
 * `NEXT_PUBLIC_ENABLE_ADULT_HEALTH_NOTICES=true`.
 */
export function RegulatedNotices({
  variant,
}: {
  variant: "landing" | "footer";
}) {
  const geo = useViewerGeo();
  if (process.env.NEXT_PUBLIC_ENABLE_ADULT_HEALTH_NOTICES !== "true") {
    return null;
  }
  const plan = planNotices({
    country: geo.country,
    region: geo.region,
    regulated: geo.regulated,
    isLandingPage: variant === "landing",
  });

  if (variant === "landing") {
    if (!plan.alLanding && !plan.txLanding) return null;
    return (
      <aside
        aria-label="Health notice"
        data-testid="regulated-landing-notice"
        className="hush-glass space-y-3 rounded-2xl p-4 text-[rgba(244,236,228,0.82)]"
        style={noticeStyle}
      >
        {plan.alLanding ? <Warnings lines={AL_WARNINGS} /> : null}
        {plan.txLanding ? <Warnings lines={TX_WARNINGS} /> : null}
      </aside>
    );
  }

  if (!plan.samhsa) return null;
  return (
    <section
      aria-label="Helpline"
      data-testid="regulated-footer-notice"
      className="border-t border-[rgba(232,184,125,0.14)] pt-5"
    >
      <SamhsaHelplineNotice />
    </section>
  );
}

export { AL_WARNINGS, TX_WARNINGS, SAMHSA_FOOTER, NOTICE_FONT_PX };
