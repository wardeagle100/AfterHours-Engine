/**
 * Central brand + pricing SKUs for Hush 412 / Room 412 / Elena.
 * Keep studio, series, character, and price strings here — nowhere else.
 *
 * Payments: 2fans guest card checkout ($7.99) is the default live web CTA;
 * NOWPayments is blocked for US owners and kept only for legacy IPNs.
 * Fanvue = Experiences + OAuth Creator Payments (Checkout Links removed).
 */

export const siteConfig = {
  studio: {
    name: "Hush 412",
    tagline: "Behind the Door",
    legalName: "Hush 412",
  },
  series: {
    id: "room-412",
    title: "Room 412",
    slug: "room-412",
    tone: "consensual romantic-noir POV",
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
    /**
     * Custom Fantasy credit packs.
     * Fanvue = higher list; NOWPayments = crypto discount.
     * storyboard = 2 credits; animate = 8 credits (see src/lib/credits.ts).
     */
    creditPacks: {
      pack10: {
        credits: 10,
        fanvue: {
          sku: "credits-pack-10-fanvue",
          priceUsd: 14.99,
          label: "10 Fantasy Credits — Fanvue",
        },
        nowpayments: {
          sku: "credits-pack-10-crypto",
          priceUsd: 11.99,
          currencies: ["USDC", "SOL"] as const,
          label: "10 Fantasy Credits — Crypto",
        },
      },
      pack30: {
        credits: 30,
        fanvue: {
          sku: "credits-pack-30-fanvue",
          priceUsd: 34.99,
          label: "30 Fantasy Credits — Fanvue",
        },
        nowpayments: {
          sku: "credits-pack-30-crypto",
          priceUsd: 27.99,
          currencies: ["USDC", "SOL"] as const,
          label: "30 Fantasy Credits — Crypto",
        },
      },
    },
  },
  fantasy: {
    storyboardCredits: 2,
    animateCredits: 8,
    licensing: {
      imageModel: "FLUX.1-schnell" as const,
      /** not FLUX.1-dev */
      imageModelVariant: "schnell" as const,
      elenaLora: "elena_ah_v1" as const,
      i2vModel: "Wan 2.2 I2V" as const,
      i2vLicense: "Apache-2.0" as const,
      storyboardLlmDefaultBaseUrl: "https://api.x.ai/v1",
      storyboardLlmDefaultModel: "grok-4.7",
      storyboardLlmDefaultReasoningEffort: "low" as const,
      runpodWebhookSigQuery: "sig" as const,
    },
  },
  /** Intertwined Roleplay — Room 412 Phone. */
  roleplay: {
    personas: ["hotel_stranger", "executive_suite", "forbidden_ex"] as const,
    turnCredits: 1,
    voiceNoteCredits: 2,
    freeTeaseTurns: 3,
    /** Phone turns granted per $7.99 2fans unlock (override: TWOFANS_UNLOCK_TURNS). */
    paidUnlockTurns: 250,
    distillMessageWindow: 8,
    fromRoleplayStoryboardCredits: 2,
  },
  payments: {
    /** Day-1 live default CTA rail (mainstream romantic companion). */
    defaultLiveRail: "stripe" as const,
    rails: ["stripe", "2fans", "nowpayments", "fanvue"] as const,
    /** Stripe recurring subscription — "Become More Than Friends" (Room 412 Key). */
    stripe: {
      sku: "room-412-more-than-friends",
      priceUsd: 12.99,
      interval: "month" as const,
      label: "Become More Than Friends",
      cardDescriptors: ["HUSH412"] as const,
      monthlyTurns: 500,
    },
    /** Legacy 2fans (Dropfans) guest card checkout — kept for archived/fallback rail tests. */
    twofans: {
      sku: "room-412-phone-2fans",
      priceUsd: 7.99,
      label: "Unlock Room 412",
      cardDescriptors: ["DROPFANS", "CENTROBILL"] as const,
    },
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
    nowpaymentsEnabled: false,
    fanvueCheckoutLinkEnabled: false,
    fanvueExperiencesEnabled: true,
    fanvueOAuthEnabled: true,
    fanvueCreatorProfilePath: true,
    fanvueWebhooksScaffolded: true,
  } as const;
}
