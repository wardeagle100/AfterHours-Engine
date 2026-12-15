import assert from "node:assert/strict";
import { before, beforeEach, describe, it } from "node:test";

type Listener = (e: { isTrusted: boolean }) => void;

const listeners = new Map<string, Listener[]>();
const store = new Map<string, string>();
let reduced = false;
let audioContexts = 0;
let oscillators = 0;
let vibrations: unknown[] = [];

function fire(type: string, isTrusted = true) {
  for (const l of listeners.get(type) ?? []) l({ isTrusted });
}

function makeParam() {
  return {
    value: 0,
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
  };
}

class FakeAudioContext {
  currentTime = 0;
  destination = {};
  constructor() {
    audioContexts++;
  }
  resume() {
    return Promise.resolve();
  }
  createGain() {
    return { gain: makeParam(), connect: (n: unknown) => n };
  }
  createOscillator() {
    oscillators++;
    return {
      type: "sine",
      frequency: makeParam(),
      connect: (n: unknown) => n,
      start() {},
      stop() {},
    };
  }
}

Object.assign(globalThis, {
  window: {
    addEventListener(type: string, fn: Listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
    matchMedia: () => ({ matches: reduced }),
    AudioContext: FakeAudioContext,
  },
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    vibrate: (p: unknown) => {
      vibrations.push(p);
      return true;
    },
  },
});

let fx: typeof import("./presenceFx");

describe("presence feedback (message land)", () => {
  before(async () => {
    fx = await import("./presenceFx");
  });

  beforeEach(() => {
    store.clear();
    reduced = false;
    audioContexts = 0;
    oscillators = 0;
    vibrations = [];
    fx.setPresenceMuted(false);
  });

  it("plays no audio and no haptic before a user gesture", () => {
    fx.armPresenceFx();
    assert.equal(fx.playMessageLand(), false);
    assert.equal(fx.buzz(), false);
    assert.equal(audioContexts, 0, "AudioContext must not be created pre-gesture");
    assert.equal(vibrations.length, 0);
  });

  it("ignores synthetic (untrusted) events as a gesture", () => {
    fx.armPresenceFx();
    fire("pointerdown", false);
    assert.equal(fx.playMessageLand(), false);
  });

  it("plays sound and haptic after a trusted gesture", () => {
    fx.armPresenceFx();
    fire("pointerdown", true);
    assert.equal(fx.playMessageLand(), true);
    assert.ok(oscillators >= 2);
    assert.equal(fx.buzz(), true);
    assert.equal(vibrations.length, 1);
  });

  it("mute silences sound and haptic and persists", () => {
    fire("pointerdown", true);
    fx.setPresenceMuted(true);
    assert.equal(store.get("hush412_phone_muted"), "1");
    assert.equal(fx.isPresenceMuted(), true);
    assert.equal(fx.playMessageLand(), false);
    assert.equal(fx.buzz(), false);
    fx.setPresenceMuted(false);
    assert.equal(store.get("hush412_phone_muted"), "0");
    assert.equal(fx.playMessageLand(), true);
  });

  it("prefers-reduced-motion skips the haptic", () => {
    fire("pointerdown", true);
    reduced = true;
    assert.equal(fx.buzz(), false);
    assert.equal(vibrations.length, 0);
  });
});
