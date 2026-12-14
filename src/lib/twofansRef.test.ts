import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import {
  externalRefToSessionId,
  isSessionUuid,
  isValidExternalRef,
  sessionIdToExternalRef,
} from "./twofansRef";

describe("2fans externalRef <-> sessionId", () => {
  it("strips hyphens to a 32-char ref that satisfies the 2fans pattern", () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    const ref = sessionIdToExternalRef(id);
    assert.equal(ref, "123e4567e89b42d3a456426614174000");
    assert.equal(ref?.length, 32);
    assert.ok(isValidExternalRef(ref));
  });

  it("round-trips random UUIDs in both directions", () => {
    for (let i = 0; i < 50; i++) {
      const id = randomUUID();
      const ref = sessionIdToExternalRef(id);
      assert.ok(ref && isValidExternalRef(ref));
      assert.equal(externalRefToSessionId(ref), id);
    }
  });

  it("is case-insensitive and canonicalizes to lowercase", () => {
    const id = "123E4567-E89B-42D3-A456-426614174000";
    const ref = sessionIdToExternalRef(id);
    assert.equal(ref, "123e4567e89b42d3a456426614174000");
    assert.equal(
      externalRefToSessionId(ref!.toUpperCase()),
      "123e4567-e89b-42d3-a456-426614174000",
    );
  });

  it("rejects values that are not one of ours", () => {
    assert.equal(sessionIdToExternalRef("not-a-uuid"), null);
    assert.equal(sessionIdToExternalRef(""), null);
    assert.equal(sessionIdToExternalRef(undefined), null);
    assert.equal(sessionIdToExternalRef(42), null);
    assert.equal(externalRefToSessionId("tg_48213377"), null);
    assert.equal(externalRefToSessionId("abc"), null);
    assert.equal(externalRefToSessionId("z".repeat(32)), null);
    assert.equal(externalRefToSessionId("a".repeat(33)), null);
    assert.equal(externalRefToSessionId(null), null);
  });

  it("validates the 2fans 1-32 [A-Za-z0-9_-] contract", () => {
    assert.ok(isValidExternalRef("a"));
    assert.ok(isValidExternalRef("A_b-9"));
    assert.ok(isValidExternalRef("x".repeat(32)));
    assert.ok(!isValidExternalRef(""));
    assert.ok(!isValidExternalRef("x".repeat(33)));
    assert.ok(!isValidExternalRef("a b"));
    assert.ok(!isValidExternalRef("a.b"));
    assert.ok(!isValidExternalRef(undefined));
  });

  it("recognizes canonical session UUIDs", () => {
    assert.ok(isSessionUuid(randomUUID()));
    assert.ok(!isSessionUuid("123e4567e89b42d3a456426614174000"));
  });
});
