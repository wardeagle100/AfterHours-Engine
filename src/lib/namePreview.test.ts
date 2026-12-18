import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPhoneticVariants, previewName } from "./namePreview";
import {
  clearAvailableNameStemsCache,
  filterAvailableVariants,
  getAvailableNameStems,
  resolveAvailablePhoneticKey,
} from "./nameStemAvailability";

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

  it("includes only baby / bey-bee seed variants (no unbaked ba-by)", () => {
    const keys = buildPhoneticVariants("baby");
    assert.deepEqual(keys, ["baby", "bey-bee"]);
    assert.equal(keys.includes("ba-by"), false);
  });
});

describe("nameStemAvailability", () => {
  it("returns null when Bunny Storage credentials are unset", async () => {
    clearAvailableNameStemsCache();
    const stems = await getAvailableNameStems({ env: {} });
    assert.equal(stems, null);
  });

  it("lists baked .m4a stems, caches within TTL, and filters dead pills", async () => {
    clearAvailableNameStemsCache();
    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls += 1;
      return new Response(
        JSON.stringify([
          { ObjectName: "baby.m4a", IsDirectory: false },
          { ObjectName: "bey-bee.m4a", IsDirectory: false },
          { ObjectName: "devon.m4a", IsDirectory: false },
          { ObjectName: "dev-on.m4a", IsDirectory: false },
          { ObjectName: "subdir", IsDirectory: true },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const env = {
      BUNNY_STORAGE_HOST: "ny.storage.bunnycdn.com",
      BUNNY_STORAGE_ZONE: "afterhours-media-100",
      BUNNY_STORAGE_PASSWORD: "secret",
    };

    const first = await getAvailableNameStems({
      env,
      fetchImpl: mockFetch,
      now: 1000,
    });
    const second = await getAvailableNameStems({
      env,
      fetchImpl: mockFetch,
      now: 2000,
    });
    assert.equal(calls, 1);
    assert.ok(first);
    assert.equal(first, second);
    assert.equal(first.has("devon"), true);
    assert.equal(first.has("alex"), false);

    process.env.BUNNY_CDN_PULL_HOST = "preview-tester.b-cdn.net";
    delete process.env.BUNNY_CDN_HOST;

    const devon = previewName("Devon");
    assert.equal(devon.ok, true);
    if (devon.ok) {
      const kept = filterAvailableVariants(devon.variants, first);
      assert.deepEqual(
        kept.map((v) => v.phoneticKey),
        ["devon", "dev-on"],
      );
    }

    const alex = previewName("Alex");
    assert.equal(alex.ok, true);
    if (alex.ok) {
      const kept = filterAvailableVariants(alex.variants, first);
      assert.deepEqual(kept, []);
    }

    assert.equal(resolveAvailablePhoneticKey("dev-on", first), "dev-on");
    assert.equal(resolveAvailablePhoneticKey("alex", first), "baby");
    assert.equal(resolveAvailablePhoneticKey("alex", null), "alex");
  });
});
