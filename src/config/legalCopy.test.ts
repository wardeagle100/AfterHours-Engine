import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BRAND,
  COMPLIANCE_BAR_TEXT,
  LEGAL_DRAWERS,
  getLegalDrawer,
} from "./legalCopy";
import { siteConfig } from "./siteConfig";

const flat = (id: Parameters<typeof getLegalDrawer>[0]) =>
  getLegalDrawer(id).sections.flatMap((s) => [s.heading, ...s.body]).join("\n");

describe("compliance bar + legal drawers", () => {
  it("bar text is exactly the approved wording", () => {
    assert.equal(
      COMPLIANCE_BAR_TEXT,
      "18+ Adults Only · 100% AI-Generated Fictional Characters · 18 U.S.C. § 2257 Exempt · Card Descriptor: DROPFANS / CENTROBILL · Support: support@hush412.com",
    );
  });

  it("exposes the four drawers in order", () => {
    assert.deepEqual(
      LEGAL_DRAWERS.map((d) => d.label),
      ["AI & 2257 Disclosure", "Billing & Refunds", "Terms", "Privacy"],
    );
  });

  it("AI & 2257 drawer covers 18+, synthetic, zero real performers, 2257", () => {
    const text = flat("ai-2257");
    assert.match(text, /18 years of age or older/);
    assert.match(text, /100% synthetic/i);
    assert.match(text, /zero real performers/i);
    assert.match(text, /18 U\.S\.C\. § 2257/);
    assert.match(text, /not a physically real person/i);
  });

  it("Billing drawer covers descriptors, 48 hours and both support addresses", () => {
    const text = flat("billing");
    for (const d of BRAND.cardDescriptors) assert.match(text, new RegExp(d));
    assert.match(text, /48 hours/);
    assert.match(text, /support@hush412\.com/);
    assert.match(text, /support@2fans\.io/);
    assert.match(text, /before opening a bank dispute/i);
  });

  it("keeps descriptors consistent with siteConfig", () => {
    assert.deepEqual(
      [...siteConfig.payments.twofans.cardDescriptors],
      [...BRAND.cardDescriptors],
    );
    assert.equal(siteConfig.payments.twofans.priceUsd, BRAND.priceUsd);
  });
});
