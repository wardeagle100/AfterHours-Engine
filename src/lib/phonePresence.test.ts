import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canBuzz,
  canPlayLandSound,
  DELIVERED_AFTER_MS,
  getStoryHandoff,
  isHandoffChoice,
  READ_AFTER_MS,
  receiptAt,
  receiptForHistory,
  receiptLabel,
  TYPING_MAX_MS,
  TYPING_MIN_MS,
  typingHoldMs,
} from "./phonePresence";

describe("typingHoldMs", () => {
  it("stays inside the 1.5–2.5s window for any reply length", () => {
    assert.equal(typingHoldMs(""), TYPING_MIN_MS);
    assert.equal(typingHoldMs("hi"), TYPING_MIN_MS);
    assert.equal(typingHoldMs("x".repeat(5000)), TYPING_MAX_MS);
    for (const n of [0, 10, 40, 90, 160, 400]) {
      const ms = typingHoldMs("a".repeat(n));
      assert.ok(ms >= TYPING_MIN_MS && ms <= TYPING_MAX_MS, `n=${n} ms=${ms}`);
    }
  });

  it("grows with reply length", () => {
    assert.ok(typingHoldMs("a".repeat(120)) > typingHoldMs("a".repeat(60)));
  });
});

describe("receipts", () => {
  it("walks sent → delivered → read on the timeline", () => {
    assert.equal(receiptAt(0), "sent");
    assert.equal(receiptAt(DELIVERED_AFTER_MS - 1), "sent");
    assert.equal(receiptAt(DELIVERED_AFTER_MS), "delivered");
    assert.equal(receiptAt(READ_AFTER_MS - 1), "delivered");
    assert.equal(receiptAt(READ_AFTER_MS), "read");
    assert.ok(DELIVERED_AFTER_MS < READ_AFTER_MS);
  });

  it("labels use the Delivered / Read wording", () => {
    assert.equal(receiptLabel("delivered"), "Delivered");
    assert.equal(receiptLabel("read"), "Read");
  });

  it("only the latest user message carries a receipt", () => {
    const msgs = [
      { id: "a", role: "user" },
      { id: "b", role: "assistant" },
      { id: "c", role: "user" },
    ];
    assert.deepEqual(receiptForHistory(msgs, { c: "delivered" }), {
      id: "c",
      state: "delivered",
    });
    assert.equal(receiptForHistory(msgs, {}), null);
  });

  it("a persisted user message that Elena answered reads as Read", () => {
    const msgs = [
      { id: "a", role: "user" },
      { id: "b", role: "assistant" },
    ];
    assert.deepEqual(receiptForHistory(msgs, {}), { id: "a", state: "read" });
  });

  it("opener-only threads and empty threads have no receipt", () => {
    assert.equal(receiptForHistory([{ id: "o", role: "assistant" }], {}), null);
    assert.equal(receiptForHistory([], {}), null);
  });
});

describe("message-land feedback rules", () => {
  const base = { muted: false, userActivated: true, reducedMotion: false };

  it("plays only after a user gesture (no autoplay audio)", () => {
    assert.equal(canPlayLandSound({ ...base, userActivated: false }), false);
    assert.equal(canPlayLandSound(base), true);
  });

  it("mute silences both sound and haptics", () => {
    assert.equal(canPlayLandSound({ ...base, muted: true }), false);
    assert.equal(canBuzz({ ...base, muted: true }), false);
  });

  it("reduced motion suppresses the haptic but not the (muteable) sound", () => {
    assert.equal(canBuzz({ ...base, reducedMotion: true }), false);
    assert.equal(canPlayLandSound({ ...base, reducedMotion: true }), true);
  });

  it("haptics also wait for a gesture", () => {
    assert.equal(canBuzz({ ...base, userActivated: false }), false);
    assert.equal(canBuzz(base), true);
  });
});

describe("story handoff whitelist", () => {
  it("accepts the Take the key choice id from the episode graph", () => {
    assert.equal(isHandoffChoice("took_key"), true);
    const h = getStoryHandoff("took_key");
    assert.ok(h);
    assert.equal(h.persona, "hotel_stranger");
    assert.match(h.message, /key/i);
    assert.match(h.contextLabel, /took the key/i);
  });

  it("rejects everything else, including prototype keys", () => {
    for (const v of [
      "order_drink",
      "",
      "constructor",
      "__proto__",
      "toString",
      "hasOwnProperty",
      null,
      undefined,
      42,
    ]) {
      assert.equal(isHandoffChoice(v), false, String(v));
      assert.equal(getStoryHandoff(v), null, String(v));
    }
  });

  it("opener copy is R-rated adult fiction with no placeholders", () => {
    const h = getStoryHandoff("took_key")!;
    assert.doesNotMatch(h.message, /TBD|\[|\]|teen|school|minor/i);
    assert.ok(h.message.length < 200);
  });
});
