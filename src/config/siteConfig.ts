/**
 * Central brand + pricing SKUs for AfterHours / Room 412 / Elena.
 * Keep studio, series, character, and price strings here — nowhere else.
 *
 * Payments (2026-12-01): NOWPayments is the default live web CTA.
 * Fanvue Checkout Links stay off until FANVUE_CHECKOUT_APPROVED=true.
 */

/** Adult Fanvue Checkout Links require prior written approval. Default: off. */
export function isFanvueCheckoutApproved(): boolean {
  const raw = process.env.FANVUE_CHECKOUT_APPROVED?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

export const siteConfig = {
  studio: {
    name: "AfterHours",
    tagline: "Interactive adult series",
    legalName: "AfterHours",
  },
  series: {
    id: "room-412",
    title: "Room 412",
    slug: "room-412",
    tone: "consensual romantic-erotic POV",
  },
  character: {
    id: "elena",
    name: "Elena",
    displayName: "Elena",
    fictional: true,
    minimumPortrayedAge: 25,
  },
  compliance: {
    launchRegion: "US" as const,
    viewerMinimumAge: 18,
    characterMinimumAge: 25,
    syntheticDisclosure:
      "Audio personalization uses a licensed synthetic voice. This is not a live person speaking your name. Elena is a fictional character.",
  },
  media: {
    publicRatingLabel: "R-rated",
    introDurationLabel: "2-min",
    explicitRequires: [
      "age_clickwrap",
      "age_verified",
      "entitlement",
    ] as const,
  },
  pricing: {
    episode1: {
      sku: "room-412-ep1",
      intro: {
        sku: "room-412-ep1-intro",
        priceUsd: 0,
        durationMinutes: 2,
        rating: "R" as const,
        label: "Free 2-min R-rated intro",
      },
      /** Default live web checkout (MVP day-1). */
      nowpayments: {
        sku: "room-412-ep1-crypto",
        priceUsd: 5.99,
        currencies: ["USDC", "SOL"] as const,
        label: "Unlock Episode 1 — Crypto",
        requiresAgeVerified: true,
        defaultCta: true as const,
      },
      /**
       * Fanvue Checkout Link — adult use needs written approval.
       * Without FANVUE_CHECKOUT_APPROVED, links must stay SFW-only / hidden on web.
       */
      fanvue: {
        sku: "room-412-ep1-fanvue",
        priceUsd: 7.99,
        currency: "USD" as const,
        label: "Unlock Episode 1 — Fanvue",
        requiresCheckoutApproval: true as const,
      },
    },
    postUnlockOptIn: {
      channels: ["email", "telegram"] as const,
      purpose: "Episode 2 Tuesday drop",
    },
  },
  payments: {
    /** Day-1 live default CTA rail. */
    defaultLiveRail: "nowpayments" as const,
    /** Scaffolded rails (Fanvue Checkout Link gated separately). */
    rails: ["nowpayments", "fanvue"] as const,
    fanvue: {
      checkoutLinksNeedWrittenApproval: true,
      /** Adult AI OK on verified creator profile (80/20); separate from Checkout Links. */
      creatorProfileAdultAiOk: true,
      creatorSplit: "80/20" as const,
      approvalChecklist: [
        "KYC",
        "5 posts",
        "show age-gate",
        "show 2257",
        "show AI disclosure",
      ] as const,
    },
  },
} as const;

export type SiteConfig = typeof siteConfig;

/** Resolved checkout UX flags for server/UI. */
export function getCheckoutFlags() {
  const fanvueApproved = isFanvueCheckoutApproved();
  return {
    defaultRail: siteConfig.payments.defaultLiveRail,
    nowpaymentsEnabled: true,
    fanvueCheckoutLinkEnabled: fanvueApproved,
    fanvueCreatorProfilePath: true,
    fanvueWebhooksScaffolded: true,
  } as const;
}
