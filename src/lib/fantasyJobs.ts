import type { GeneratedSceneSpec } from "./fantasyDirector";

export type FantasyJobStatus =
  | "screening"
  | "rejected"
  | "rendering_storyboard"
  | "awaiting_approval"
  | "rendering_video"
  | "completed"
  | "failed";

export type FantasyJob = {
  id: string;
  sessionId: string;
  episodeId: string | null;
  userPrompt: string;
  chosenNameSnapshot: string;
  phoneticKeySnapshot: string;
  ttsSpellingSnapshot: string;
  status: FantasyJobStatus;
  rejectionReason: string | null;
  runpodStoryboardJobId: string | null;
  runpodVideoJobId: string | null;
  creditsReserved: number;
  title: string | null;
  scenes: GeneratedSceneSpec[];
  sceneArtifacts: FantasySceneArtifact[];
  createdAt: Date;
  updatedAt: Date;
};

export type FantasySceneArtifact = {
  sceneIndex: 1 | 2 | 3;
  nodeKey: string;
  keyframeCdnPath: string | null;
  previewVoiceCdnPath: string | null;
  hlsDirectoryPath: string | null;
  prefixStemPath: string | null;
  nameStemPath: string | null;
  suffixStemPath: string | null;
};

export type PrivateEpisodeRecord = {
  id: string;
  ownerSessionId: string;
  isCustom: true;
  published: false;
  title: string;
  entryNodeId: string;
  nodeIds: string[];
};

export type NameAudioCacheEntry = {
  phoneticKey: string;
  bunnyObjectKey: string;
  source: "qwen3_tts";
};

export type EntitlementRecord = {
  id: string;
  sessionId: string;
  productSku: string;
  episodeId: string;
  source: "fantasy";
  externalRef: string;
};

export type FantasyJobStore = {
  create(job: FantasyJob): Promise<FantasyJob>;
  get(jobId: string): Promise<FantasyJob | null>;
  update(jobId: string, patch: Partial<FantasyJob>): Promise<FantasyJob>;
  createPrivateEpisode(ep: PrivateEpisodeRecord): Promise<PrivateEpisodeRecord>;
  getEpisode(episodeId: string): Promise<PrivateEpisodeRecord | null>;
  upsertNameAudio(entry: NameAudioCacheEntry): Promise<void>;
  getNameAudio(phoneticKey: string): Promise<NameAudioCacheEntry | null>;
  grantEntitlement(ent: EntitlementRecord): Promise<EntitlementRecord>;
  listEntitlements(sessionId: string): Promise<EntitlementRecord[]>;
};

function newId(prefix = "fj"): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`
  );
}

export function createMemoryFantasyJobStore(): FantasyJobStore & {
  reset(): void;
  allJobs(): FantasyJob[];
  allEpisodes(): PrivateEpisodeRecord[];
} {
  const jobs = new Map<string, FantasyJob>();
  const episodes = new Map<string, PrivateEpisodeRecord>();
  const nameAudio = new Map<string, NameAudioCacheEntry>();
  const entitlements = new Map<string, EntitlementRecord>();

  return {
    async create(job) {
      jobs.set(job.id, { ...job, scenes: [...job.scenes], sceneArtifacts: [...job.sceneArtifacts] });
      return jobs.get(job.id)!;
    },
    async get(jobId) {
      const j = jobs.get(jobId);
      return j ? { ...j, scenes: [...j.scenes], sceneArtifacts: [...j.sceneArtifacts] } : null;
    },
    async update(jobId, patch) {
      const cur = jobs.get(jobId);
      if (!cur) throw new Error(`fantasy job not found: ${jobId}`);
      const next: FantasyJob = {
        ...cur,
        ...patch,
        scenes: patch.scenes ? [...patch.scenes] : [...cur.scenes],
        sceneArtifacts: patch.sceneArtifacts
          ? [...patch.sceneArtifacts]
          : [...cur.sceneArtifacts],
        updatedAt: new Date(),
      };
      jobs.set(jobId, next);
      return { ...next, scenes: [...next.scenes], sceneArtifacts: [...next.sceneArtifacts] };
    },
    async createPrivateEpisode(ep) {
      episodes.set(ep.id, { ...ep, nodeIds: [...ep.nodeIds] });
      return episodes.get(ep.id)!;
    },
    async getEpisode(episodeId) {
      const ep = episodes.get(episodeId);
      return ep ? { ...ep, nodeIds: [...ep.nodeIds] } : null;
    },
    async upsertNameAudio(entry) {
      nameAudio.set(entry.phoneticKey, { ...entry });
    },
    async getNameAudio(phoneticKey) {
      const e = nameAudio.get(phoneticKey);
      return e ? { ...e } : null;
    },
    async grantEntitlement(ent) {
      entitlements.set(ent.id, { ...ent });
      return { ...ent };
    },
    async listEntitlements(sessionId) {
      return [...entitlements.values()].filter((e) => e.sessionId === sessionId);
    },
    reset() {
      jobs.clear();
      episodes.clear();
      nameAudio.clear();
      entitlements.clear();
    },
    allJobs() {
      return [...jobs.values()];
    },
    allEpisodes() {
      return [...episodes.values()];
    },
  };
}

export function newFantasyJobId(): string {
  return newId("fj");
}

export function newEpisodeId(): string {
  return newId("ep");
}

export function nodeKeyForScene(index: 1 | 2 | 3): string {
  return `custom_s${index}`;
}
