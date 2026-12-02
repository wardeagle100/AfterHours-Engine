/**
 * Central brand + pricing SKUs for AfterHours / Room 412 / Elena.
 * Keep studio, series, character, and price strings here — nowhere else.
 *
 * Payments: NOWPayments is the default live web CTA.
 * Fanvue = Experiences + OAuth Creator Payments (Checkout Links removed).
 */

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
    synthetic2257Exemption: true as const,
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
       * Fanvue Experiences / creator payments (OAuth).
       * No Checkout Links — fulfilment via signed webhooks only.
       */
      fanvue: {
        sku: "room-412-ep1-fanvue",
        priceUsd: 7.99,
        currency: "USD" as const,
        label: "Unlock Episode 1 — Fanvue",
        externalActionId: "room-412-ep1-unlock",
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
    rails: ["nowpayments", "fanvue"] as const,
    fanvue: {
      checkoutLinks: false as const,
      experiences: true as const,
      oauthScopes: [
        "read:self",
        "read:creator",
        "read:experience",
      ] as const,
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
  return {
    defaultRail: siteConfig.payments.defaultLiveRail,
    nowpaymentsEnabled: true,
    fanvueCheckoutLinkEnabled: false,
    fanvueExperiencesEnabled: true,
    fanvueOAuthEnabled: true,
    fanvueCreatorProfilePath: true,
    fanvueWebhooksScaffolded: true,
  } as const;
}
