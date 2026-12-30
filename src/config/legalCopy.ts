/**
 * Public legal / billing copy for hush412.com (Mainstream Romantic Noir Companion).
 *
 * Hush 412 is an 18+ non-explicit interactive romantic-noir fiction and AI
 * companion experience billed via Stripe (cancel-anytime monthly membership).
 * Business-entity / custodian details stay env-driven (compliance.ts) and render only when configured.
 */

import { getCustodianFromEnv } from "./compliance";
import { SAMHSA_PLAIN } from "./healthNotices";

export const BRAND = {
  domain: "hush412.com",
  supportEmail: "support@hush412.com",
  cardSupportEmail: "support@hush412.com",
  technicalIssueResolutionHours: 48,
  cardDescriptors: ["HUSH412"] as const,
  priceUsd: 12.99,
  billingInterval: "month",
} as const;

/** Exact compact-bar text (keep in sync with product copy; asserted in tests). */
export const COMPLIANCE_BAR_TEXT =
  "18+ Interactive Fiction · 100% AI-Generated Fictional Characters · Non-Explicit Romantic Noir · Billing: Stripe (HUSH412) · Support: support@hush412.com";

export type LegalDrawerId = "ai-2257" | "billing" | "terms" | "privacy";

export type LegalSection = { heading: string; body: string[] };

export type LegalDrawerContent = {
  id: LegalDrawerId;
  label: string;
  title: string;
  sections: LegalSection[];
};

export const LEGAL_DRAWERS: readonly LegalDrawerContent[] = [
  {
    id: "ai-2257",
    label: "AI Disclosure",
    title: "AI & Synthetic Media Disclosure",
    sections: [
      {
        heading: "18+ interactive romantic fiction",
        body: [
          "hush412.com is an interactive romantic-noir story and AI companion experience intended for adults 18 years of age or older (or the age of majority where you live, if higher). Do not enter if you are under 18.",
        ],
      },
      {
        heading: "100% synthetic AI characters and voices",
        body: [
          "Every character, image, video and voice on hush412.com is 100% synthetic and AI-generated. There are zero real performers and zero real-person likenesses, voices or identities. Elena and every other character are fictional adults portrayed as 25 or older.",
          "Room 412 Phone replies are written by AI. Elena is an AI character, not a physically real person. If you sincerely ask whether she is real, she will tell you plainly that she is AI.",
          "Audio personalization uses a licensed synthetic voice; it is not a live person speaking your name.",
        ],
      },
      {
        heading: "Non-explicit content standard",
        body: [
          "Hush 412 features moody cinema, romantic tension and late-night conversation, and does not host or generate explicit nudity or sexually explicit pornography.",
        ],
      },
      {
        heading: "Support resources",
        body: [SAMHSA_PLAIN],
      },
    ],
  },
  {
    id: "billing",
    label: "Billing & Refunds",
    title: "Billing & Refunds",
    sections: [
      {
        heading: "What you are buying",
        body: [
          "Becoming More Than Friends (Room 412 Key) is a $12.99 USD/month recurring digital membership that unlocks Episode 1 scenes and 500 monthly Room 412 Phone messages with Elena. You can cancel anytime before your next renewal.",
        ],
      },
      {
        heading: "Who bills you and what shows on your statement",
        body: [
          "Payments are processed securely via Stripe (including Apple Pay, Google Pay and major cards). We never see or store your full card number.",
          "Charges appear on your statement as HUSH412.",
        ],
      },
      {
        heading: "Cancellations, technical problems and refunds",
        body: [
          "You may cancel your subscription at any time by emailing support@hush412.com or through your Stripe receipt/portal link; access continues through the end of the paid billing period.",
          "Digital memberships are generally non-refundable once used, except where required by law. If you paid and Room 412 did not unlock, or you hit another technical issue, email support@hush412.com with the time of purchase. We aim to resolve technical issues within 48 hours of your report.",
          "Please contact support@hush412.com before opening a bank dispute so we can resolve any billing question quickly. Refunded or disputed charges automatically end unlocked access.",
        ],
      },
    ],
  },
  {
    id: "terms",
    label: "Terms",
    title: "Terms of Use",
    sections: [
      {
        heading: "Eligibility",
        body: [
          "You must be 18 or older to use hush412.com. You confirm this when you enter Room 412.",
        ],
      },
      {
        heading: "Fictional & non-explicit content rules",
        body: [
          "All content is fictional and AI-generated. You agree not to use hush412.com to request or generate sexually explicit pornography, content involving minors or characters under 25, real people or celebrities, non-consensual acts, violence, or other themes blocked by our safety filters.",
        ],
      },
      {
        heading: "Your license",
        body: [
          "A membership gives you a personal, non-transferable, non-commercial right to use unlocked Room 412 features. Do not scrape, redistribute, or resell content or outputs.",
        ],
      },
      {
        heading: "No guarantees",
        body: [
          "AI replies can be wrong, repetitive or unavailable. The service is provided as is, and features may change. Memberships and purchases are governed by the Billing & Refunds terms above.",
        ],
      },
      {
        heading: "Wellbeing resources",
        body: [SAMHSA_PLAIN],
      },
      {
        heading: "Contact",
        body: ["Questions: support@hush412.com."],
      },
    ],
  },
  {
    id: "privacy",
    label: "Privacy",
    title: "Privacy",
    sections: [
      {
        heading: "What we keep",
        body: [
          "You can start immediately with an anonymous session identifier, your chosen first name for spoken personalization, your Room 412 chat messages (to generate replies and story memory), and anonymous funnel events keyed to an opaque session key.",
          "We do not collect government ID.",
        ],
      },
      {
        heading: "Payments",
        body: [
          "Card and wallet payments happen on Stripe Checkout. We receive only the Stripe checkout/subscription identifiers, payment status and the session reference linking your membership to your Room 412 session. We do not store your card number.",
        ],
      },
      {
        heading: "Service providers",
        body: [
          "We use hosting, database, CDN, payment, AI text and synthetic voice providers to run the service. They process data only to provide it.",
        ],
      },
      {
        heading: "Your choices",
        body: [
          "To ask about, cancel, or delete data tied to your session, email support@hush412.com.",
        ],
      },
    ],
  },
] as const;

/** Business entity / custodian rows, only for values actually configured. */
function custodianSection(): LegalSection | null {
  const c = getCustodianFromEnv();
  const entity = [
    c.businessEntityName,
    c.registeredAgentAddress && `Registered agent: ${c.registeredAgentAddress}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const custodian = [c.name, c.address, c.email, c.phone]
    .filter(Boolean)
    .join(" · ");
  const body = [
    entity && `Business entity: ${entity}`,
    custodian && `Custodian of records: ${custodian}`,
  ].filter((line): line is string => Boolean(line));
  return body.length ? { heading: "Business entity", body } : null;
}

export function getLegalDrawer(id: LegalDrawerId): LegalDrawerContent {
  const found = LEGAL_DRAWERS.find((d) => d.id === id);
  if (!found) throw new Error(`unknown legal drawer: ${id}`);
  if (id !== "ai-2257") return found;
  const extra = custodianSection();
  return extra ? { ...found, sections: [...found.sections, extra] } : found;
}
