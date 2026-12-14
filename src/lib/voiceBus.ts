/**
 * Shared "Elena is speaking" signal for the stage's reactive voice aura.
 *
 * Same-origin audio is routed through a Web Audio AnalyserNode for real
 * frequency data. Cross-origin CDN stems cannot be analysed without CORS (and
 * wiring them into Web Audio would mute them), so those fall back to a smooth
 * synthetic envelope that is active exactly while the element is playing.
 */

type Tracked = {
  speaking: boolean;
};

const BIN_COUNT = 64;

let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let freq: Uint8Array<ArrayBuffer> | null = null;
const analysed = new WeakSet<HTMLMediaElement>();
const speakingIds = new Set<string>();
let analysedActive = 0;
let level = 0;
const bins = new Float32Array(BIN_COUNT);
let nextId = 1;

function isSameOrigin(src: string): boolean {
  if (typeof window === "undefined" || !src) return false;
  try {
    return new URL(src, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

function ensureAnalyser(): AnalyserNode | null {
  if (typeof window === "undefined") return null;
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (!analyser) {
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      analyser.connect(ctx.destination);
      freq = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
    return analyser;
  } catch {
    return null;
  }
}

function tryAnalyse(el: HTMLMediaElement): boolean {
  if (analysed.has(el)) return true;
  if (!isSameOrigin(el.currentSrc || el.src)) return false;
  const node = ensureAnalyser();
  if (!node || !ctx) return false;
  try {
    const source = ctx.createMediaElementSource(el);
    source.connect(node);
    analysed.add(el);
    return true;
  } catch {
    return false;
  }
}

export const voiceBus = {
  setSpeaking(id: string, on: boolean) {
    if (on) speakingIds.add(id);
    else speakingIds.delete(id);
  },

  /** Follow an audio element's play state and (when safe) analyse it. */
  track(el: HTMLMediaElement): () => void {
    const id = `media-${nextId++}`;
    const state: Tracked = { speaking: false };
    const on = () => {
      if (ctx?.state === "suspended") void ctx.resume().catch(() => undefined);
      if (!state.speaking && tryAnalyse(el)) analysedActive += 1;
      state.speaking = true;
      voiceBus.setSpeaking(id, true);
    };
    const off = () => {
      if (state.speaking && analysed.has(el)) {
        analysedActive = Math.max(0, analysedActive - 1);
      }
      state.speaking = false;
      voiceBus.setSpeaking(id, false);
    };
    el.addEventListener("playing", on);
    el.addEventListener("pause", off);
    el.addEventListener("ended", off);
    el.addEventListener("error", off);
    return () => {
      el.removeEventListener("playing", on);
      el.removeEventListener("pause", off);
      el.removeEventListener("ended", off);
      el.removeEventListener("error", off);
      off();
    };
  },

  /** Advance one frame; returns smoothed 0..1 level and per-bin energies. */
  sample(nowMs: number): { level: number; bins: Float32Array; speaking: boolean } {
    const t = nowMs / 1000;
    const speaking = speakingIds.size > 0;
    let target = 0;
    if (speaking && analysedActive > 0 && analyser && freq) {
      analyser.getByteFrequencyData(freq);
      let sum = 0;
      for (let i = 0; i < BIN_COUNT; i += 1) {
        const v = (freq[Math.min(freq.length - 1, i * 2)] ?? 0) / 255;
        bins[i] = bins[i] * 0.6 + v * 0.4;
        sum += v;
      }
      target = Math.min(1, (sum / BIN_COUNT) * 2.2);
    } else if (speaking) {
      const env =
        0.42 +
        0.22 * Math.sin(t * 8.7) +
        0.16 * Math.sin(t * 13.1 + 1.3) +
        0.1 * Math.sin(t * 3.9 + 0.4);
      target = Math.max(0.12, Math.min(1, env));
      for (let i = 0; i < BIN_COUNT; i += 1) {
        const shape = 1 - Math.abs(i / BIN_COUNT - 0.35) * 1.1;
        const v =
          target *
          shape *
          (0.55 + 0.45 * Math.sin(t * (6 + (i % 7)) + i * 0.9));
        bins[i] = bins[i] * 0.55 + Math.max(0, v) * 0.45;
      }
    } else {
      for (let i = 0; i < BIN_COUNT; i += 1) bins[i] *= 0.9;
    }
    level += (target - level) * (target > level ? 0.28 : 0.1);
    return { level, bins, speaking };
  },
};

export const VOICE_BIN_COUNT = BIN_COUNT;
