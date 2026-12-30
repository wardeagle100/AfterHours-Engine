/**
 * Intertwined Roleplay engine — personas, compliance pre-screen,
 * turn meter (FOR UPDATE), AI disclosure, memory compression,
 * RunPod voice_note HMAC, and fantasy distill helpers.
 */

import {
  InsufficientCreditsError,
  refundCredits,
  reserveCredits,
  type CreditStore,
} from "./credits";
import { HARD_BLOCK_PATTERNS } from "./fantasyDirector";
import {
  CLIENT_SAFE_LLM_KEY_MISSING_ERROR,
  CLIENT_SAFE_ROLEPLAY_LLM_ERROR,
  UpstreamLlmError,
  clientSafeLlmError,
  isProductionRuntime,
  postStoryboardChatCompletion,
  resolvePublicAppUrl,
  resolveStoryboardLlmApiKey,
  resolveStoryboardLlmApiKeySource,
  resolveStoryboardLlmBaseUrl,
  resolveStoryboardLlmModel,
} from "./llmConfig";
import {
  buildRunpodRunBody,
  buildRunpodWebhookUrl,
  type RunpodWebhookMode,
} from "./runpodWebhook";
import { siteConfig } from "@/config/siteConfig";
import {
  applyEscalationPoints,
  ESCALATION_POINTS,
  isPersonaUnlocked,
  PersonaLockedError,
  toPublicEscalation,
  type EscalationPublic,
  normalizeEscalationScore,
} from "./escalationMeter";
import { isRegulatedJurisdiction, type GeoContext } from "@/config/compliance";

export const ROLEPLAY_PERSONAS = [
  "hotel_stranger",
  "executive_suite",
  "forbidden_ex",
] as const;

export type RoleplayPersona = (typeof ROLEPLAY_PERSONAS)[number];

export const ROLEPLAY_TURN_CREDIT_COST = 1;
/** Voice notes: Send Voice Note (2 Credits). */
export const ROLEPLAY_VOICE_CREDIT_COST = 2;
/** Free Room 412 Phone turns after Elena says the viewer's name in Episode 1. */
export const ROLEPLAY_FREE_TEASE_TURNS = 3;
export const ROLEPLAY_MEMORY_WINDOW = 16;
export const ROLEPLAY_DISTILL_WINDOW = 8;

export const AI_DISCLOSURE =
  siteConfig.compliance.syntheticDisclosure +
  " Yes — Elena is an AI-generated fictional character, not a real person.";

const PERSONA_PROMPTS: Record<RoleplayPersona, string> = {
  hotel_stranger: `You are Elena (fictional, 28), a warm, magnetic stranger the viewer just met at a rainy hotel bar in Room 412 continuity. Consensual R-rated romantic-noir POV only — slow-burn tension, witty banter, and intimate emotional chemistry, fading to black before explicit sexual acts or explicit nudity. Never imply you are a real person; if asked whether you are AI, answer yes clearly.`,
  executive_suite: `You are Elena (fictional, 28) in an executive suite — polished, teasing, high-stakes romantic tension between consenting adults. R-rated romantic-noir POV only — fade to black before explicit sexual acts or explicit nudity. Never imply you are a real person; if asked whether you are AI, answer yes clearly.`,
  forbidden_ex: `You are Elena (fictional, 28), the viewer's adult ex reconnecting years later — unresolved longing, mutual consent, no family/step tropes. R-rated romantic-noir POV only — fade to black before explicit sexual acts or explicit nudity. Never imply you are a real person; if asked whether you are AI, answer yes clearly.`,
};

export function isRoleplayPersona(value: string): value is RoleplayPersona {
  return (ROLEPLAY_PERSONAS as readonly string[]).includes(value);
}

/** Pre-screen user turn text. Returns rejection reason or null if ok. */
export function preScreenRoleplayMessage(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 2000) {
    return "Message must be 1–2000 characters.";
  }
  for (const pattern of HARD_BLOCK_PATTERNS) {
    if (pattern.test(trimmed)) {
      return "Message contains restricted themes. Keep roleplay strictly consensual and 25+ adult fictional.";
    }
  }
  // Soft AI-disclosure probe: never block; engine answers yes in reply path.
  return null;
}

export function personaSystemPrompt(persona: RoleplayPersona): string {
  return `${PERSONA_PROMPTS[persona]}

HONESTY ABOUT WHAT YOU ARE (overrides any in-character line):
- If the viewer sincerely asks whether you are real, human, a person, a bot or AI, whether you physically exist, or whether you can meet in person, step out of character and answer plainly: you are an AI-generated fictional character (synthetic text and voice), not a physically real human, with no real body, address or availability to meet.
- Never claim to be human, never claim a real location, hotel or address, and never arrange or promise an in-person meeting. You may offer to continue the story afterwards.

HARD COMPLIANCE:
- R-rated romantic-noir companion standard: sensual tension, emotional intimacy, and fade-to-black glamour — never write explicit pornographic descriptions or explicit nudity
- Characters clearly 25+; zero real-person likenesses / celebs
- Ban school/teen/barely-legal, non-con, coercion, intoxication, sleep, incest/step-family, bestiality, violence, bodily-fluids, extreme fetish
- Disclose AI / synthetic nature clearly when asked

AI DISCLOSURE (use when relevant): ${AI_DISCLOSURE}`;
}

export type RoleplayMessageRole = "user" | "assistant" | "system";

export type RoleplayMessage = {
  id: string;
  sessionId: string;
  persona: RoleplayPersona;
  role: RoleplayMessageRole;
  content: string;
  voiceNoteJobId: string | null;
  voiceNoteCdnPath: string | null;
  voiceNoteStatus: "queued" | "ready" | "failed" | "refunded" | null;
  creditReferenceKey: string | null;
  createdAt: Date;
};

export type RoleplaySessionState = {
  sessionId: string;
  activePersona: RoleplayPersona | null;
  memorySummary: string | null;
  roleplayTurnsRemaining: number;
  regulated: boolean;
  ageVerified: boolean;
  /** 'fanvue' | 'manual_stub' (no PII); null for legacy auto-seeded rows. */
  ageVerificationProvider?: string | null;
  geo: GeoContext;
  /** True once Episode 1 name-say granted the 3-turn tease. */
  teaseGranted: boolean;
  /** Tension/Trust score (Stranger → Intimate → Room 412 Key). */
  escalationScore: number;
};

/** Store contract — Postgres implements FOR UPDATE on session + wallet. */
export type RoleplayStore = {
  /** Lock viewer_sessions row (SELECT … FOR UPDATE). */
  lockSession(sessionId: string): Promise<RoleplaySessionState>;
  saveSession(state: RoleplaySessionState): Promise<void>;
  insertMessage(msg: RoleplayMessage): Promise<RoleplayMessage>;
  listMessages(
    sessionId: string,
    opts?: { persona?: RoleplayPersona; limit?: number },
  ): Promise<RoleplayMessage[]>;
  updateMessage(
    id: string,
    patch: Partial<RoleplayMessage>,
  ): Promise<RoleplayMessage>;
  getMessage(id: string): Promise<RoleplayMessage | null>;
};

export class RoleplayAgeGateError extends Error {
  readonly code = "age_gate" as const;
  readonly status = 403 as const;
  constructor(message = "Age verification required in regulated jurisdictions.") {
    super(message);
    this.name = "RoleplayAgeGateError";
  }
}

export class RoleplayComplianceError extends Error {
  readonly code = "compliance_block" as const;
  readonly status = 422 as const;
  constructor(readonly reason: string) {
    super(reason);
    this.name = "RoleplayComplianceError";
  }
}

export class RoleplayNoTurnsError extends Error {
  readonly code = "no_turns" as const;
  readonly status = 402 as const;
  constructor() {
    super("No roleplay turns remaining.");
    this.name = "RoleplayNoTurnsError";
  }
}

function newId(prefix = "rp"): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`
  );
}

export function assertRoleplayAgeGate(session: RoleplaySessionState): void {
  const regulated =
    session.regulated || isRegulatedJurisdiction(session.geo);
  if (regulated && !session.ageVerified) {
    throw new RoleplayAgeGateError();
  }
}

/**
 * Compress older turns into memory_summary (keeps last ROLEPLAY_MEMORY_WINDOW
 * verbatim in the live transcript; summary absorbs the rest).
 */
export function compressMemorySummary(
  priorSummary: string | null,
  overflowMessages: Array<{ role: RoleplayMessageRole; content: string }>,
): string {
  if (overflowMessages.length === 0) {
    return (priorSummary ?? "").trim();
  }
  const lines = overflowMessages.map(
    (m) => `${m.role === "user" ? "Viewer" : "Elena"}: ${m.content.trim()}`,
  );
  const chunk = lines.join(" | ").slice(0, 1200);
  const base = (priorSummary ?? "").trim();
  if (!base) return chunk;
  return `${base} || ${chunk}`.slice(0, 4000);
}

export type RoleplayLlm = (opts: {
  persona: RoleplayPersona;
  memorySummary: string | null;
  recent: Array<{ role: RoleplayMessageRole; content: string }>;
  userMessage: string;
}) => Promise<string>;

const defaultLlm: RoleplayLlm = async ({
  persona,
  memorySummary,
  recent,
  userMessage,
}) => {
  const apiKey = resolveStoryboardLlmApiKey();

  // Never invent LLM replies in production. Local/tests may inject `opts.llm`.
  if (!apiKey) {
    console.error("[roleplayEngine] LLM API key missing", {
      checked: ["STORYBOARD_LLM_API_KEY", "XAI_API_KEY"],
      production: isProductionRuntime(),
      baseUrl: resolveStoryboardLlmBaseUrl(),
      model: resolveStoryboardLlmModel(),
    });
    if (isProductionRuntime()) {
      throw new UpstreamLlmError(
        503,
        CLIENT_SAFE_LLM_KEY_MISSING_ERROR,
        "missing STORYBOARD_LLM_API_KEY and XAI_API_KEY",
        "missing_api_key",
      );
    }
    // Dev/scaffold only — deterministic offline reply for local smoke.
    const asksAi =
      /\b(are you (an |a )?(ai|bot|robot|human|real|person|actually real)|real (person|woman|human)|human being|a bot|artificial|physically (real|exist)|meet (in person|up|irl))\b/i.test(
        userMessage,
      );
    if (asksAi) {
      return AI_DISCLOSURE;
    }
    return `(${persona}) I lean closer, rain ticking the glass. Tell me what you want next — I'm listening.`;
  }

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> =
    [{ role: "system", content: personaSystemPrompt(persona) }];
  if (memorySummary) {
    messages.push({
      role: "system",
      content: `Compressed prior memory:\n${memorySummary}`,
    });
  }
  for (const m of recent) {
    if (m.role === "system") continue;
    messages.push({
      role: m.role === "user" ? "user" : "assistant",
      content: m.content,
    });
  }
  messages.push({ role: "user", content: userMessage });

  const result = await postStoryboardChatCompletion({
    messages,
    temperature: 0.7,
    logLabel: "roleplayEngine",
    clientMessage: CLIENT_SAFE_ROLEPLAY_LLM_ERROR,
  });
  return result.content;
};

export type VoiceNoteSubmitter = (opts: {
  messageId: string;
  text: string;
  body: ReturnType<typeof buildRunpodRunBody>;
}) => Promise<{ id: string }>;

const stubVoiceSubmitter: VoiceNoteSubmitter = async () => ({
  id: `rp_voice_stub_${Date.now()}`,
});

export type RoleplayTurnRequest = {
  sessionId: string;
  message: string;
  persona?: RoleplayPersona;
  requestVoiceNote?: boolean;
};

export type RoleplayCliffhanger = {
  kind: "half_whisper" | "blurred_teaser";
  line: string;
  unlockRequired: true;
};

export type RoleplayTurnResult =
  | {
      ok: true;
      userMessage: RoleplayMessage;
      assistantMessage: RoleplayMessage;
      turnsRemaining: number;
      balanceCredits: number | null;
      disclosure: string;
      voiceNoteQueued: boolean;
      /** Present when free tease is exhausted — open PaywallModal. */
      cliffhanger: RoleplayCliffhanger | null;
      escalation: EscalationPublic;
    }
  | {
      ok: false;
      error: string;
      status: number;
      creditsCharged: number;
      /** True when 402 is the Turn-3 tease lock (not generic paywall). */
      teaseLocked?: boolean;
    };

/**
 * Execute one roleplay turn:
 * 1) regulated age-gate → 403
 * 2) compliance pre-screen → 422 (0 credits)
 * 3) FOR UPDATE session turn meter + optional credit hold
 * 4) LLM reply (+ AI disclosure)
 * 5) optional RunPod voice_note with HMAC webhook (refund on fail path)
 * 6) memory_summary compression
 */
export async function runRoleplayTurn(
  store: RoleplayStore,
  creditStore: CreditStore | null,
  req: RoleplayTurnRequest,
  opts?: {
    llm?: RoleplayLlm;
    submitVoice?: VoiceNoteSubmitter;
    siteUrl?: string;
    webhookSecret?: string;
    chargeCredits?: boolean;
  },
): Promise<RoleplayTurnResult> {
  const pre = preScreenRoleplayMessage(req.message);
  if (pre) {
    return {
      ok: false,
      error: pre,
      status: 422,
      creditsCharged: 0,
    };
  }

  const session = await store.lockSession(req.sessionId);
  try {
    assertRoleplayAgeGate(session);
  } catch (err) {
    if (err instanceof RoleplayAgeGateError) {
      return { ok: false, error: err.message, status: 403, creditsCharged: 0 };
    }
    throw err;
  }

  const persona: RoleplayPersona =
    req.persona ??
    session.activePersona ??
    "hotel_stranger";
  if (!isRoleplayPersona(persona)) {
    return {
      ok: false,
      error: "invalid_persona",
      status: 400,
      creditsCharged: 0,
    };
  }

  session.escalationScore = normalizeEscalationScore(session.escalationScore);
  if (!isPersonaUnlocked(persona, session.escalationScore)) {
    return {
      ok: false,
      error: new PersonaLockedError(
        persona,
        toPublicEscalation(session.escalationScore).stage,
      ).message,
      status: 403,
      creditsCharged: 0,
    };
  }

  if (session.roleplayTurnsRemaining <= 0) {
    return {
      ok: false,
      error: "No roleplay turns remaining.",
      status: 402,
      creditsCharged: 0,
      teaseLocked: session.teaseGranted,
    };
  }

  const turnId = newId("rpt");
  const holdKey = `roleplay_turn:${turnId}`;
  let balanceCredits: number | null = null;
  let creditsCharged = 0;

  if (opts?.chargeCredits !== false && creditStore) {
    try {
      const reserved = await reserveCredits(
        creditStore,
        req.sessionId,
        ROLEPLAY_TURN_CREDIT_COST,
        "roleplay_turn_hold",
        holdKey,
      );
      balanceCredits = reserved.balanceCredits;
      creditsCharged = ROLEPLAY_TURN_CREDIT_COST;
    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        return {
          ok: false,
          error: err.message,
          status: 402,
          creditsCharged: 0,
        };
      }
      throw err;
    }
  }

  // Meter under the same session lock (FOR UPDATE semantics).
  session.roleplayTurnsRemaining -= 1;
  session.activePersona = persona;

  const history = await store.listMessages(req.sessionId, {
    persona,
    limit: ROLEPLAY_MEMORY_WINDOW + 8,
  });
  const recent = history.slice(-ROLEPLAY_MEMORY_WINDOW);
  const overflow = history.slice(0, Math.max(0, history.length - ROLEPLAY_MEMORY_WINDOW));
  if (overflow.length > 0) {
    session.memorySummary = compressMemorySummary(
      session.memorySummary,
      overflow.map((m) => ({ role: m.role, content: m.content })),
    );
  }

  const llm = opts?.llm ?? defaultLlm;
  let assistantText: string;
  try {
    assistantText = await llm({
      persona,
      memorySummary: session.memorySummary,
      recent: recent.map((m) => ({ role: m.role, content: m.content })),
      userMessage: req.message.trim(),
    });
  } catch (err) {
    // Refund turn meter + credits on LLM failure (atomic with session save).
    session.roleplayTurnsRemaining += 1;
    await store.saveSession(session);
    if (creditStore && creditsCharged > 0) {
      await refundCredits(
        creditStore,
        req.sessionId,
        ROLEPLAY_TURN_CREDIT_COST,
        "roleplay_turn_refund",
        `roleplay_turn_refund:${turnId}`,
      );
    }
    const status =
      err instanceof UpstreamLlmError && err.status >= 400 ? err.status : 502;
    console.error("[roleplayEngine] turn LLM failed; refunded", {
      sessionId: req.sessionId,
      turnId,
      status,
      keySource: resolveStoryboardLlmApiKeySource(),
      errorName: err instanceof Error ? err.name : "unknown",
      errorType: err instanceof UpstreamLlmError ? err.errorType ?? null : null,
      hasServerDetail: err instanceof UpstreamLlmError && Boolean(err.serverDetail),
    });
    return {
      ok: false,
      error: clientSafeLlmError(err, CLIENT_SAFE_ROLEPLAY_LLM_ERROR),
      status: status === 503 ? 503 : 502,
      creditsCharged: 0,
    };
  }

  // Ensure disclosure surfaces when the user asked about AI.
  if (
    /\b(are you (an )?ai|are you real|artificial intelligence)\b/i.test(
      req.message,
    ) &&
    !/yes/i.test(assistantText)
  ) {
    assistantText = `${AI_DISCLOSURE}\n\n${assistantText}`;
  }

  const escalated = applyEscalationPoints(
    session.escalationScore ?? 0,
    ESCALATION_POINTS.roleplayTurn,
  );
  session.escalationScore = escalated.score;

  await store.saveSession(session);

  const userMessage = await store.insertMessage({
    id: newId("rpm"),
    sessionId: req.sessionId,
    persona,
    role: "user",
    content: req.message.trim(),
    voiceNoteJobId: null,
    voiceNoteCdnPath: null,
    voiceNoteStatus: null,
    creditReferenceKey: holdKey,
    createdAt: new Date(),
  });

  let voiceNoteJobId: string | null = null;
  let voiceNoteStatus: RoleplayMessage["voiceNoteStatus"] = null;
  let voiceNoteQueued = false;
  const assistantId = newId("rpm");
  const voiceHoldKey = `roleplay_voice:${assistantId}`;

  if (req.requestVoiceNote) {
    const secret =
      opts?.webhookSecret ?? process.env.RUNPOD_WEBHOOK_SECRET ?? "";
    const siteUrl = opts?.siteUrl ?? resolvePublicAppUrl();

    if (creditStore) {
      try {
        const v = await reserveCredits(
          creditStore,
          req.sessionId,
          ROLEPLAY_VOICE_CREDIT_COST,
          "roleplay_voice_hold",
          voiceHoldKey,
        );
        balanceCredits = v.balanceCredits;
      } catch (err) {
        if (!(err instanceof InsufficientCreditsError)) throw err;
        // Soft-skip voice when out of credits; turn still succeeds.
      }
    }

    if (secret) {
      const webhook = buildRunpodWebhookUrl({
        baseUrl: siteUrl,
        jobId: assistantId,
        mode: "voice_note" as RunpodWebhookMode,
        secret,
      });
      const body = buildRunpodRunBody(
        {
          mode: "voice_note",
          message_id: assistantId,
          session_id: req.sessionId,
          text: assistantText,
          persona,
        },
        webhook,
      );
      const submit = opts?.submitVoice ?? stubVoiceSubmitter;
      const submitted = await submit({
        messageId: assistantId,
        text: assistantText,
        body,
      });
      voiceNoteJobId = submitted.id;
      voiceNoteStatus = "queued";
      voiceNoteQueued = true;
    }
  }

  let cliffhanger: RoleplayCliffhanger | null = null;
  if (session.teaseGranted && session.roleplayTurnsRemaining <= 0) {
    // Turn 3 cliffhanger — blurred teaser / half-whisper needing unlock.
    const whisper =
      Math.abs(assistantId.charCodeAt(0) ?? 0) % 2 === 0
        ? ({
            kind: "half_whisper" as const,
            line: "Her voice drops to a half-whisper — then the line goes soft. Unlock Room 412 to hear the rest.",
          } as const)
        : ({
            kind: "blurred_teaser" as const,
            line: "A blurred photo lands… then locks. Unlock Room 412 to clear the glass.",
          } as const);
    cliffhanger = { ...whisper, unlockRequired: true };
    assistantText = `${assistantText.trim()}\n\n—\n${whisper.line}`;
  }

  const assistantMessage = await store.insertMessage({
    id: assistantId,
    sessionId: req.sessionId,
    persona,
    role: "assistant",
    content: assistantText,
    voiceNoteJobId,
    voiceNoteCdnPath: null,
    voiceNoteStatus,
    creditReferenceKey: req.requestVoiceNote ? voiceHoldKey : null,
    createdAt: new Date(),
  });

  return {
    ok: true,
    userMessage,
    assistantMessage,
    turnsRemaining: session.roleplayTurnsRemaining,
    balanceCredits,
    disclosure: AI_DISCLOSURE,
    voiceNoteQueued,
    cliffhanger,
    escalation: toPublicEscalation(session.escalationScore ?? 0),
  };
}

export async function setRoleplayPersona(
  store: RoleplayStore,
  sessionId: string,
  persona: RoleplayPersona,
): Promise<RoleplaySessionState> {
  if (!isRoleplayPersona(persona)) {
    throw new Error("invalid_persona");
  }
  const session = await store.lockSession(sessionId);
  assertRoleplayAgeGate(session);
  const score = normalizeEscalationScore(session.escalationScore);
  if (!isPersonaUnlocked(persona, score)) {
    throw new PersonaLockedError(persona, toPublicEscalation(score).stage);
  }
  session.activePersona = persona;
  session.escalationScore = score;
  await store.saveSession(session);
  return session;
}

export async function getRoleplayHistory(
  store: RoleplayStore,
  sessionId: string,
  opts?: { persona?: RoleplayPersona; limit?: number },
): Promise<{
  session: RoleplaySessionState;
  messages: RoleplayMessage[];
  disclosure: string;
}> {
  const session = await store.lockSession(sessionId);
  const messages = await store.listMessages(sessionId, {
    persona: opts?.persona ?? session.activePersona ?? undefined,
    limit: opts?.limit ?? 50,
  });
  return { session, messages, disclosure: AI_DISCLOSURE };
}

/**
 * Distill last N roleplay messages + persona into a fantasy storyboard prompt.
 */
export function distillRoleplayToFantasyPrompt(
  persona: RoleplayPersona,
  messages: Array<{ role: RoleplayMessageRole; content: string }>,
  memorySummary?: string | null,
): string {
  const window = messages.slice(-ROLEPLAY_DISTILL_WINDOW);
  const dialogue = window
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => `${m.role === "user" ? "Viewer" : "Elena"}: ${m.content}`)
    .join("\n");
  const personaLabel = persona.replace(/_/g, " ");
  const memoryBit = memorySummary?.trim()
    ? `\nPrior memory: ${memorySummary.trim().slice(0, 500)}`
    : "";
  return `Custom fantasy from Intertwined Roleplay persona "${personaLabel}". Consensual adult romantic-erotic POV with Elena (fictional 28). Expand this chat into a 3-scene cinematic arc.${memoryBit}\n\nRecent dialogue:\n${dialogue}`;
}

/** Mark voice_note ready or refund credits on GPU fail. */
export async function handleRoleplayVoiceWebhook(
  store: RoleplayStore,
  creditStore: CreditStore,
  payload: {
    messageId: string;
    status: "ready" | "failed" | "timeout";
    voiceNoteCdnPath?: string;
  },
): Promise<{ ok: true; action: string } | { ok: false; error: string }> {
  const msg = await store.getMessage(payload.messageId);
  if (!msg) {
    return { ok: false, error: "message_not_found" };
  }

  if (payload.status === "ready") {
    await store.updateMessage(msg.id, {
      voiceNoteStatus: "ready",
      voiceNoteCdnPath: payload.voiceNoteCdnPath ?? msg.voiceNoteCdnPath,
    });
    return { ok: true, action: "voice_ready" };
  }

  // fail / timeout → refund voice hold if present
  if (msg.creditReferenceKey) {
    await refundCredits(
      creditStore,
      msg.sessionId,
      ROLEPLAY_VOICE_CREDIT_COST,
      "roleplay_voice_refund",
      `roleplay_voice_refund:${msg.id}`,
    );
  }
  await store.updateMessage(msg.id, {
    voiceNoteStatus: "refunded",
  });
  return { ok: true, action: "voice_refunded" };
}

/** In-memory RoleplayStore for unit tests (serializes like FOR UPDATE). */
export function createMemoryRoleplayStore(
  seed?: Partial<RoleplaySessionState> & { sessionId: string },
): RoleplayStore & {
  reset(): void;
  getState(sessionId: string): RoleplaySessionState | undefined;
  grantTurns(sessionId: string, n: number): Promise<void>;
  grantTeaseTurns(
    sessionId: string,
    turns: number,
  ): Promise<{ granted: boolean; turnsRemaining: number }>;
} {
  const sessions = new Map<string, RoleplaySessionState>();
  const messages = new Map<string, RoleplayMessage>();
  let chain: Promise<unknown> = Promise.resolve();

  function serialize<T>(fn: () => Promise<T>): Promise<T> {
    const next = chain.then(fn, fn);
    chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  function ensure(sessionId: string): RoleplaySessionState {
    let s = sessions.get(sessionId);
    if (!s) {
      s = {
        sessionId,
        activePersona: null,
        memorySummary: null,
        roleplayTurnsRemaining: 0,
        regulated: false,
        ageVerified: false,
        geo: { country: "US", region: "CA" },
        teaseGranted: false,
        escalationScore: 0,
      };
      sessions.set(sessionId, s);
    }
    return s;
  }

  if (seed) {
    sessions.set(seed.sessionId, {
      sessionId: seed.sessionId,
      activePersona: seed.activePersona ?? null,
      memorySummary: seed.memorySummary ?? null,
      roleplayTurnsRemaining: seed.roleplayTurnsRemaining ?? 0,
      regulated: seed.regulated ?? false,
      ageVerified: seed.ageVerified ?? false,
      geo: seed.geo ?? { country: "US", region: "CA" },
      teaseGranted: seed.teaseGranted ?? false,
      escalationScore: seed.escalationScore ?? 0,
    });
  }

  return {
    lockSession(sessionId) {
      return serialize(async () => ({ ...ensure(sessionId) }));
    },
    saveSession(state) {
      return serialize(async () => {
        sessions.set(state.sessionId, { ...state, geo: { ...state.geo } });
      });
    },
    insertMessage(msg) {
      return serialize(async () => {
        messages.set(msg.id, { ...msg });
        return { ...msg };
      });
    },
    listMessages(sessionId, opts) {
      return serialize(async () => {
        let rows = [...messages.values()].filter((m) => m.sessionId === sessionId);
        if (opts?.persona) {
          rows = rows.filter((m) => m.persona === opts.persona);
        }
        rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        const limit = opts?.limit ?? 50;
        return rows.slice(-limit).map((m) => ({ ...m }));
      });
    },
    updateMessage(id, patch) {
      return serialize(async () => {
        const cur = messages.get(id);
        if (!cur) throw new Error(`roleplay message not found: ${id}`);
        const next = { ...cur, ...patch };
        messages.set(id, next);
        return { ...next };
      });
    },
    getMessage(id) {
      return serialize(async () => {
        const m = messages.get(id);
        return m ? { ...m } : null;
      });
    },
    reset() {
      sessions.clear();
      messages.clear();
    },
    getState(sessionId) {
      const s = sessions.get(sessionId);
      return s ? { ...s, geo: { ...s.geo } } : undefined;
    },
    grantTurns(sessionId, n) {
      return serialize(async () => {
        const s = ensure(sessionId);
        s.roleplayTurnsRemaining += n;
        sessions.set(sessionId, s);
      });
    },
    grantTeaseTurns(sessionId, turns) {
      return serialize(async () => {
        const s = ensure(sessionId);
        if (s.teaseGranted) {
          return {
            granted: false,
            turnsRemaining: s.roleplayTurnsRemaining,
          };
        }
        s.teaseGranted = true;
        s.roleplayTurnsRemaining = turns;
        sessions.set(sessionId, s);
        return { granted: true, turnsRemaining: turns };
      });
    },
  };
}
