import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPhoneticVariants, previewName } from "./namePreview";

describe("namePreview", () => {
  it("returns phonetic variants with preview URLs", () => {
    process.env.BUNNY_CDN_PULL_HOST = "preview-tester.b-cdn.net";
    delete process.env.BUNNY_CDN_HOST;

    const result = previewName("Devon");
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.name, "Devon");
    assert.ok(result.variants.length >= 1);
    assert.equal(result.variants[0]?.phoneticKey, "devon");
    assert.match(
      result.variants[0]?.previewUrl ?? "",
      /^https:\/\/preview-tester\.b-cdn\.net\/stems\/names\//,
    );
  });

  it("rejects blocklisted names", () => {
    const result = previewName("Taylor Swift");
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.error, "name_rejected");
  });

  it("includes baby / bey-bee seed variants", () => {
    const keys = buildPhoneticVariants("baby");
    assert.ok(keys.includes("baby"));
    assert.ok(keys.includes("bey-bee"));
  });
});
