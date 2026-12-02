/**
 * Web Audio splice engine.
 * Schedules [prefix + name + suffix] over a continuous ambient room-tone loop.
 * No microphone — name stem is a pre-baked CDN asset selected at onboarding.
 */

export type SpliceBuffers = {
  ambient: AudioBuffer;
  prefix: AudioBuffer;
  name: AudioBuffer;
  suffix: AudioBuffer;
};

export type ScheduledSplice = {
  cueId: string;
  atSeconds: number;
  startedAtContextTime: number;
};

export class AudioSpliceEngine {
  private ctx: AudioContext | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;
  private unlocked = false;

  /** Must be called from a user gesture (first tap). */
  async unlock(): Promise<AudioContext> {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
    this.unlocked = true;
    return this.ctx;
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  async decodeUrl(url: string): Promise<AudioBuffer> {
    const ctx = this.ctx ?? (await this.unlock());
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch audio: ${url} (${res.status})`);
    }
    const raw = await res.arrayBuffer();
    return ctx.decodeAudioData(raw.slice(0));
  }

  /** Start looping ambient room-tone. Call after unlock + decode. */
  startAmbient(buffer: AudioBuffer, gain = 0.7): void {
    if (!this.ctx) {
      throw new Error("AudioSpliceEngine not unlocked");
    }
    this.stopAmbient();
    const gainNode = this.ctx.createGain();
    gainNode.gain.value = gain;
    gainNode.connect(this.ctx.destination);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gainNode);
    source.start(0);

    this.ambientSource = source;
    this.ambientGain = gainNode;
  }

  stopAmbient(): void {
    try {
      this.ambientSource?.stop();
    } catch {
      /* already stopped */
    }
    this.ambientSource?.disconnect();
    this.ambientGain?.disconnect();
    this.ambientSource = null;
    this.ambientGain = null;
  }

  /**
   * Schedule prefix → name → suffix in sequence at a media-relative cue time.
   * `mediaCurrentTime` is the HLS/video clock at schedule time.
   */
  scheduleSplice(
    buffers: Pick<SpliceBuffers, "prefix" | "name" | "suffix">,
    cue: { id: string; atSeconds: number },
    mediaCurrentTime: number,
  ): ScheduledSplice | null {
    if (!this.ctx) {
      throw new Error("AudioSpliceEngine not unlocked");
    }
    const delay = cue.atSeconds - mediaCurrentTime;
    if (delay < -0.05) {
      return null;
    }
    const startAt = this.ctx.currentTime + Math.max(0, delay);
    let cursor = startAt;

    for (const key of ["prefix", "name", "suffix"] as const) {
      const source = this.ctx.createBufferSource();
      source.buffer = buffers[key];
      source.connect(this.ctx.destination);
      source.start(cursor);
      cursor += buffers[key].duration;
    }

    return {
      cueId: cue.id,
      atSeconds: cue.atSeconds,
      startedAtContextTime: startAt,
    };
  }

  dispose(): void {
    this.stopAmbient();
    void this.ctx?.close();
    this.ctx = null;
    this.unlocked = false;
  }
}
