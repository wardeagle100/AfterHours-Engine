"use client";

import { useSyncExternalStore } from "react";
import {
  canBuzz,
  canPlayLandSound,
  PRESENCE_MUTE_KEY,
  type FeedbackPrefs,
} from "./phonePresence";

/**
 * Message-land feedback for the Phone: a soft synthesised "tick" and a short
 * haptic. Nothing plays before the visitor has interacted with the page (browser
 * autoplay policy), nothing plays while muted, and haptics are skipped under
 * prefers-reduced-motion. No audio assets: the tick is a two-partial sine
 * envelope, so there is nothing to fetch or fail.
 */

let activated = false;
let armed = false;
let ctx: AudioContext | null = null;
const muteListeners = new Set<() => void>();

function readMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PRESENCE_MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

let mutedCache: boolean | null = null;

export function isPresenceMuted(): boolean {
  if (mutedCache === null) mutedCache = readMuted();
  return mutedCache;
}

export function setPresenceMuted(next: boolean): void {
  mutedCache = next;
  try {
    window.localStorage.setItem(PRESENCE_MUTE_KEY, next ? "1" : "0");
  } catch {
    /* private mode: keep the in-memory value for this tab */
  }
  muteListeners.forEach((l) => l());
}

export function usePresenceMuted(): boolean {
  return useSyncExternalStore(
    (cb) => {
      muteListeners.add(cb);
      return () => muteListeners.delete(cb);
    },
    isPresenceMuted,
    () => false,
  );
}

/** Start listening for the first real user gesture. Safe to call repeatedly. */
export function armPresenceFx(): void {
  if (typeof window === "undefined" || armed) return;
  armed = true;
  const mark = (e: Event) => {
    if (e.isTrusted) activated = true;
  };
  for (const evt of ["pointerdown", "keydown", "touchend", "click"] as const) {
    window.addEventListener(evt, mark, { capture: true, passive: true });
  }
}

function prefs(): FeedbackPrefs {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  const browserActive = Boolean(
    (nav as (Navigator & { userActivation?: { hasBeenActive: boolean } }) | undefined)
      ?.userActivation?.hasBeenActive,
  );
  return {
    muted: isPresenceMuted(),
    userActivated: activated || browserActive,
    reducedMotion:
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
}

function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Soft two-note "message landed" tick. No-op until allowed. */
export function playMessageLand(): boolean {
  if (typeof window === "undefined" || !canPlayLandSound(prefs())) return false;
  const ac = audioContext();
  if (!ac) return false;
  void ac.resume?.().catch(() => undefined);
  const t0 = ac.currentTime + 0.01;
  const master = ac.createGain();
  master.gain.value = 0.06;
  master.connect(ac.destination);
  [
    { f: 880, at: 0, len: 0.16 },
    { f: 1318.5, at: 0.07, len: 0.2 },
  ].forEach(({ f, at, len }) => {
    const osc = ac.createOscillator();
    const env = ac.createGain();
    osc.type = "sine";
    osc.frequency.value = f;
    env.gain.setValueAtTime(0.0001, t0 + at);
    env.gain.exponentialRampToValueAtTime(1, t0 + at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
    osc.connect(env).connect(master);
    osc.start(t0 + at);
    osc.stop(t0 + at + len + 0.02);
  });
  return true;
}

/** Short haptic where supported (Android Chrome); silent elsewhere. */
export function buzz(): boolean {
  if (typeof navigator === "undefined" || !canBuzz(prefs())) return false;
  if (typeof navigator.vibrate !== "function") return false;
  return navigator.vibrate([14, 40, 10]);
}

/** Sound + haptic for a newly landed message. */
export function messageLandFeedback(): void {
  playMessageLand();
  buzz();
}
