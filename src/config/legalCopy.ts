/**
 * Public legal / billing copy for hush412.com.
 *
 * Descriptor wording is taken from 2fans' own documentation (Help Center:
 * charges show as "DROPFANS" or "CENTROBILL" depending on the card acquirer;
 * terms.dropfans.io §2.3/§9: the descriptor is disclosed at checkout).
 * Business-entity / custodian details stay env-driven (compliance.ts) and render only when configured.
 */

import { getCustodianFromEnv, isTxHealthWarningsEnabled } from "./compliance";
import {
  AL_WARNINGS,
  SAMHSA_PLAIN,
  TX_WARNINGS,
  stripWarningPrefix,
} from "./healthNotices";

export const BRAND = {
  domain: "hush412.com",
  supportEmail: "support@hush412.com",
  cardSupportEmail: "support@2fans.io",
  technicalIssueResolutionHours: 48,
  cardDescriptors: ["DROPFANS", "CENTROBILL"] as const,
  priceUsd: 7.99,
} as const;

/** Exact compact-bar text (keep in sync with product copy; asserted in tests). */
export const COMPLIANCE_BAR_TEXT =
  "18+ Adults Only · 100% AI-Generated Fictional Characters · 18 U.S.C. § 2257 Exempt · Card Descriptor: DROPFANS / CENTROBILL · Support: support@hush412.com";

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
    label: "AI & 2257 Disclosure",
    title: "AI & 2257 Disclosure",
    sections: [
      {
        heading: "Adults only",
        body: [
          "hush412.com is for adults 18 years of age or older (or the age of majority where you live, if higher). Do not enter if you are under 18.",
        ],
      },
      {
        heading: "100% synthetic AI characters and voices",
        body: [
          "Every character, image, video and voice on hush412.com is synthetic and AI-generated. There are zero real performers and zero real-person likenesses, voices or identities. Elena and every other character are fictional adults portrayed as 25 or older.",
          "Room 412 Phone replies are written by AI. Elena is an AI character, not a physically real person. If you sincerely ask whether she is real, she will tell you plainly that she is AI.",
          "Audio personalization uses a licensed synthetic voice; it is not a live person speaking your name.",
        ],
      },
      {
        heading: "Support resources",
        body: [SAMHSA_PLAIN],
      },
      {
        heading: "18 U.S.C. § 2257",
        body: [
          "All visual depictions on this website are synthetically / computer-generated and do not portray any actual human being. Pursuant to 18 U.S.C. § 2257 and 28 C.F.R. Part 75, record-keeping is not required for such computer-generated depictions, and this material is exempt from the record-keeping requirements of 18 U.S.C. § 2257.",
        ],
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
          "Room 412 unlock is a one-time $7.99 USD digital purchase made by card as a guest. There is no subscription and no recurring charge.",
        ],
      },
      {
        heading: "Who bills you and what shows on your statement",
        body: [
          "Payment is taken on 2fans (also called Dropfans) and processed by a regulated card acquirer. We never see or store your card number.",
          "Your statement may show DROPFANS or CENTROBILL. 2fans documents that the exact descriptor depends on the card acquirer used at checkout, and it is disclosed at checkout.",
        ],
      },
      {
        heading: "Technical problems and refunds",
        body: [
          "Digital content is generally non-refundable once unlocked. If you paid and Room 412 did not unlock, or you hit another technical issue, email support@hush412.com with the time of purchase. We aim to resolve technical issues within 48 hours of your report.",
          "For card statement inquiries (for example, to identify a DROPFANS or CENTROBILL charge), contact support@2fans.io. 2fans asks that refund requests be made within 48 hours of the transaction.",
          "Please contact us before opening a bank dispute so we can fix it quickly. Refunded or charged-back purchases are revoked automatically and the unlock is removed.",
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
          "You must be 18 or older and legally permitted to view adult material where you are. You confirm this when you continue past the age gate.",
        ],
      },
      {
        heading: "Fictional content",
        body: [
          "All content is fictional and AI-generated. You agree not to use hush412.com to create or request content involving minors or characters under 25, real people or celebrities, non-consensual acts, or other themes blocked by our filters.",
        ],
      },
      {
        heading: "Your license",
        body: [
          "A purchase gives you a personal, non-transferable, non-commercial right to use the unlocked Room 412 features. Do not scrape, redistribute, or resell content or outputs.",
        ],
      },
      {
        heading: "No guarantees",
        body: [
          "AI replies can be wrong, repetitive or unavailable. The service is provided as is, and features may change. Purchases are governed by the Billing & Refunds terms above.",
        ],
      },
      {
        heading: "Health and wellbeing notices",
        body: [
          "Some jurisdictions require health notices for adult content. Alabama Health and Human Services: " +
            AL_WARNINGS.map(stripWarningPrefix).join(" "),
          ...(isTxHealthWarningsEnabled()
            ? [
                "Texas Health and Human Services: " +
                  TX_WARNINGS.map(stripWarningPrefix).join(" "),
              ]
            : []),
          SAMHSA_PLAIN,
        ],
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
          "No account is required. We use an anonymous session identifier, your Room 412 chat messages (to generate replies and short memory), and anonymous funnel events keyed to an opaque session key.",
          "We do not collect government ID. Age verification, where required, stores only an age_verified flag and the provider name.",
        ],
      },
      {
        heading: "Payments",
        body: [
          "Card payment happens on 2fans. We receive only the order id, amount, status and the reference we sent to link your purchase to your session. We do not store your card number or your billing email.",
        ],
      },
      {
        heading: "Service providers",
        body: [
          "We use hosting, database, CDN, AI text and voice providers to run the service. They process data only to provide it.",
        ],
      },
      {
        heading: "Your choices",
        body: [
          "To ask about or delete data tied to your session, email support@hush412.com.",
        ],
      },
    ],
  },
] as const;

/** Business entity / custodian rows, only for values actually configured. */
function custodianSection(): LegalSection | null {
  const c = getCustodianFromEnv();
  const entity = [c.businessEntityName, c.registeredAgentAddress && `Registered agent: ${c.registeredAgentAddress}`]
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
