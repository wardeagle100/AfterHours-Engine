import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BRAND,
  COMPLIANCE_BAR_TEXT,
  LEGAL_DRAWERS,
  getLegalDrawer,
} from "./legalCopy";
import { siteConfig } from "./siteConfig";
import { SAMHSA_PLAIN } from "./healthNotices";

const flat = (id: Parameters<typeof getLegalDrawer>[0]) =>
  getLegalDrawer(id).sections.flatMap((s) => [s.heading, ...s.body]).join("\n");

describe("compliance bar + legal drawers (romantic noir companion)", () => {
  it("bar text is exactly the approved mainstream romantic-noir wording", () => {
    assert.equal(
      COMPLIANCE_BAR_TEXT,
      "18+ Interactive Fiction · 100% AI-Generated Fictional Characters · Non-Explicit Romantic Noir · Billing: Stripe (HUSH412) · Support: support@hush412.com",
    );
  });

  it("exposes the four drawers in order", () => {
    assert.deepEqual(
      LEGAL_DRAWERS.map((d) => d.label),
      ["AI Disclosure", "Billing & Refunds", "Terms", "Privacy"],
    );
  });

  it("AI Disclosure drawer covers 18+, synthetic, zero real performers, and non-explicit standard", () => {
    const text = flat("ai-2257");
    assert.match(text, /18 years of age or older/);
    assert.match(text, /100% synthetic/i);
    assert.match(text, /zero real performers/i);
    assert.match(text, /not a physically real person/i);
    assert.match(text, /does not host or generate explicit nudity/i);
  });

  it("Billing drawer covers Stripe, descriptor, $12.99/month, 48 hours and support email", () => {
    const text = flat("billing");
    for (const d of BRAND.cardDescriptors) assert.match(text, new RegExp(d));
    assert.match(text, /Stripe/);
    assert.match(text, /\$12\.99/);
    assert.match(text, /48 hours/);
    assert.match(text, /support@hush412\.com/);
    assert.match(text, /before opening a bank dispute/i);
  });

  it("keeps descriptors and price consistent with siteConfig.payments.stripe", () => {
    assert.deepEqual(
      [...siteConfig.payments.stripe.cardDescriptors],
      [...BRAND.cardDescriptors],
    );
    assert.equal(siteConfig.payments.stripe.priceUsd, BRAND.priceUsd);
  });

  it("never ships a TBD / placeholder string in any drawer or the bar", () => {
    const all = [
      COMPLIANCE_BAR_TEXT,
      ...LEGAL_DRAWERS.map((d) => flat(d.id)),
    ].join("\n");
    assert.doesNotMatch(all, /\bTBD\b/i);
    assert.doesNotMatch(all, /\[[A-Z0-9 _-]+\]/);
  });

  it("carries the SAMHSA helpline inside Terms", () => {
    const text = flat("terms");
    assert.ok(text.includes(SAMHSA_PLAIN));
    assert.match(text, /1-800-662-HELP/);
  });

  it("only lists a custodian/entity when configured", () => {
    const keys = [
      "NEXT_PUBLIC_BUSINESS_ENTITY_NAME",
      "NEXT_PUBLIC_REGISTERED_AGENT_ADDRESS",
      "NEXT_PUBLIC_CUSTODIAN_NAME",
      "NEXT_PUBLIC_CUSTODIAN_ADDRESS",
      "NEXT_PUBLIC_CUSTODIAN_EMAIL",
      "NEXT_PUBLIC_CUSTODIAN_PHONE",
    ];
    const saved = keys.map((k) => process.env[k]);
    try {
      for (const k of keys) delete process.env[k];
      assert.doesNotMatch(flat("ai-2257"), /Custodian of records|Business entity/i);
      process.env.NEXT_PUBLIC_CUSTODIAN_NAME = "Records Desk";
      assert.match(flat("ai-2257"), /Custodian of records: Records Desk/);
    } finally {
      keys.forEach((k, i) => {
        if (saved[i] === undefined) delete process.env[k];
        else process.env[k] = saved[i];
      });
    }
  });
});
