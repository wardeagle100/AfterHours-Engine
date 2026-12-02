/**
 * Central brand + pricing SKUs for AfterHours / Room 412 / Elena.
 * Keep studio, series, character, and price strings here — nowhere else.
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
      fanvue: {
        sku: "room-412-ep1-fanvue",
        priceUsd: 7.99,
        currency: "USD" as const,
        label: "Unlock Episode 1 — Fanvue",
      },
      nowpayments: {
        sku: "room-412-ep1-crypto",
        priceUsd: 5.99,
        currencies: ["USDC", "SOL"] as const,
        label: "Unlock Episode 1 — Crypto",
        requiresAgeVerified: true,
      },
    },
    postUnlockOptIn: {
      channels: ["email", "telegram"] as const,
      purpose: "Episode 2 Tuesday drop",
    },
  },
  payments: {
    rails: ["fanvue", "nowpayments"] as const,
  },
} as const;

export type SiteConfig = typeof siteConfig;
