import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { planNotices } from "./StateHealthNotices";

const original = process.env.NEXT_PUBLIC_ENABLE_TX_HEALTH_WARNINGS;

afterEach(() => {
  if (original === undefined) delete process.env.NEXT_PUBLIC_ENABLE_TX_HEALTH_WARNINGS;
  else process.env.NEXT_PUBLIC_ENABLE_TX_HEALTH_WARNINGS = original;
});

describe("planNotices (regulated-geo only)", () => {
  it("shows nothing to non-regulated visitors", () => {
    assert.deepEqual(
      planNotices({ country: "US", region: "CA", regulated: false, isLandingPage: true }),
      { alLanding: false, txLanding: false, samhsa: false },
    );
  });

  it("Alabama gets the HB164 landing warnings plus the SAMHSA footer", () => {
    assert.deepEqual(
      planNotices({ country: "US", region: "AL", regulated: true, isLandingPage: true }),
      { alLanding: true, txLanding: false, samhsa: true },
    );
  });

  it("accepts US- prefixed region codes", () => {
    assert.equal(
      planNotices({ country: "US", region: "us-al", regulated: true, isLandingPage: true })
        .alLanding,
      true,
    );
  });

  it("keeps the AL warnings off non-landing pages but the helpline stays", () => {
    const plan = planNotices({ country: "US", region: "AL", regulated: true });
    assert.equal(plan.alLanding, false);
    assert.equal(plan.samhsa, true);
  });

  it("Texas warnings are behind NEXT_PUBLIC_ENABLE_TX_HEALTH_WARNINGS (default off)", () => {
    delete process.env.NEXT_PUBLIC_ENABLE_TX_HEALTH_WARNINGS;
    const off = planNotices({ country: "US", region: "TX", regulated: true, isLandingPage: true });
    assert.equal(off.txLanding, false);
    assert.equal(off.samhsa, true);

    process.env.NEXT_PUBLIC_ENABLE_TX_HEALTH_WARNINGS = "true";
    const on = planNotices({ country: "US", region: "TX", regulated: true, isLandingPage: true });
    assert.equal(on.txLanding, true);
  });

  it("other regulated US states keep the SAMHSA footer only", () => {
    assert.deepEqual(
      planNotices({ country: "US", region: "UT", regulated: true, isLandingPage: true }),
      { alLanding: false, txLanding: false, samhsa: true },
    );
  });
});
