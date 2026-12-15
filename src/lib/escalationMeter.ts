/**
 * AC-30 Escalation meter — Tension/Trust: Stranger → Intimate → Room 412 Key.
 * Unlock Forbidden ex / Executive suite branches and fantasy credit discounts.
 */

import { CREDIT_COSTS } from "./credits";
import type { RoleplayPersona } from "./roleplayEngine";

export const ESCALATION_STAGES = [
  "stranger",
  "intimate",
  "room_412_key",
] as const;

export type EscalationStage = (typeof ESCALATION_STAGES)[number];

export const ESCALATION_LABELS: Record<EscalationStage, string> = {
  stranger: "Stranger",
  intimate: "Intimate",
  room_412_key: "Room 412 Key",
};

/** Inclusive score floors for each stage. */
export const ESCALATION_THRESHOLDS: Record<EscalationStage, number> = {
  stranger: 0,
  intimate: 3,
  room_412_key: 6,
};

/** Points awarded for retention actions. */
export const ESCALATION_POINTS = {
  /** Successful Phone turn (assistant reply landed). */
  roleplayTurn: 1,
  /** Story → Phone "Take the key" handoff (first time only). */
  storyHandoff: 2,
} as const;

/**
 * Personas unlocked at each stage.
 * Intimate → Forbidden ex; Room 412 Key → Executive suite.
 */
export const PERSONAS_BY_STAGE: Record<
  EscalationStage,
  readonly RoleplayPersona[]
> = {
  stranger: ["hotel_stranger"],
  intimate: ["hotel_stranger", "forbidden_ex"],
  room_412_key: ["hotel_stranger", "forbidden_ex", "executive_suite"],
};

/** Fantasy storyboard / animate credit discount at Room 412 Key. */
export const FANTASY_DISCOUNT_RATIO = 0.25;

export const PERSONA_UNLOCK_HINT: Record<RoleplayPersona, string> = {
  hotel_stranger: "Always open.",
  forbidden_ex: "Reach Intimate to unlock Forbidden ex.",
  executive_suite: "Reach Room 412 Key to unlock Executive suite.",
};

export function stageFromScore(score: number): EscalationStage {
  const n = Math.max(0, Math.floor(Number.isFinite(score) ? score : 0));
  if (n >= ESCALATION_THRESHOLDS.room_412_key) return "room_412_key";
  if (n >= ESCALATION_THRESHOLDS.intimate) return "intimate";
  return "stranger";
}

export function normalizeEscalationScore(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.floor(n), 99);
}

export function personasUnlockedAt(stage: EscalationStage): readonly RoleplayPersona[] {
  return PERSONAS_BY_STAGE[stage];
}

export function isPersonaUnlocked(
  persona: RoleplayPersona,
  scoreOrStage: number | EscalationStage,
): boolean {
  const stage =
    typeof scoreOrStage === "string"
      ? scoreOrStage
      : stageFromScore(scoreOrStage);
  return (PERSONAS_BY_STAGE[stage] as readonly string[]).includes(persona);
}

export function nextStage(stage: EscalationStage): EscalationStage | null {
  const i = ESCALATION_STAGES.indexOf(stage);
  if (i < 0 || i >= ESCALATION_STAGES.length - 1) return null;
  return ESCALATION_STAGES[i + 1]!;
}

export function pointsToNextStage(score: number): number | null {
  const stage = stageFromScore(score);
  const nxt = nextStage(stage);
  if (!nxt) return null;
  return Math.max(0, ESCALATION_THRESHOLDS[nxt] - normalizeEscalationScore(score));
}

export function progressWithinStage(score: number): {
  stage: EscalationStage;
  label: string;
  /** 0–1 fill toward the next stage (1 at Room 412 Key). */
  fill: number;
  pointsToNext: number | null;
  score: number;
} {
  const n = normalizeEscalationScore(score);
  const stage = stageFromScore(n);
  const nxt = nextStage(stage);
  if (!nxt) {
    return {
      stage,
      label: ESCALATION_LABELS[stage],
      fill: 1,
      pointsToNext: null,
      score: n,
    };
  }
  const floor = ESCALATION_THRESHOLDS[stage];
  const ceil = ESCALATION_THRESHOLDS[nxt];
  const span = Math.max(1, ceil - floor);
  const fill = Math.min(1, Math.max(0, (n - floor) / span));
  return {
    stage,
    label: ESCALATION_LABELS[stage],
    fill,
    pointsToNext: ceil - n,
    score: n,
  };
}

export function applyEscalationPoints(
  current: number,
  delta: number,
): { score: number; stage: EscalationStage; stageChanged: boolean } {
  const before = stageFromScore(current);
  const score = normalizeEscalationScore(current + delta);
  const stage = stageFromScore(score);
  return { score, stage, stageChanged: stage !== before };
}

export function hasFantasyDiscount(stage: EscalationStage): boolean {
  return stage === "room_412_key";
}

/**
 * Discounted fantasy credit cost. At Room 412 Key: 25% off, floored, min 1.
 * Elsewhere: list price from CREDIT_COSTS / siteConfig.
 */
export function fantasyCreditCost(
  kind: "storyboard" | "animate",
  scoreOrStage: number | EscalationStage,
): number {
  const base =
    kind === "storyboard" ? CREDIT_COSTS.storyboard : CREDIT_COSTS.animate;
  const stage =
    typeof scoreOrStage === "string"
      ? scoreOrStage
      : stageFromScore(scoreOrStage);
  if (!hasFantasyDiscount(stage)) return base;
  return Math.max(1, Math.floor(base * (1 - FANTASY_DISCOUNT_RATIO)));
}

export type EscalationPublic = {
  score: number;
  stage: EscalationStage;
  label: string;
  fill: number;
  pointsToNext: number | null;
  unlockedPersonas: RoleplayPersona[];
  fantasyDiscount: boolean;
  fantasyCosts: { storyboard: number; animate: number };
};

export function toPublicEscalation(score: number): EscalationPublic {
  const progress = progressWithinStage(score);
  return {
    score: progress.score,
    stage: progress.stage,
    label: progress.label,
    fill: progress.fill,
    pointsToNext: progress.pointsToNext,
    unlockedPersonas: [...personasUnlockedAt(progress.stage)],
    fantasyDiscount: hasFantasyDiscount(progress.stage),
    fantasyCosts: {
      storyboard: fantasyCreditCost("storyboard", progress.stage),
      animate: fantasyCreditCost("animate", progress.stage),
    },
  };
}

export class PersonaLockedError extends Error {
  readonly code = "persona_locked" as const;
  readonly status = 403;
  constructor(
    readonly persona: RoleplayPersona,
    readonly stage: EscalationStage,
  ) {
    super(PERSONA_UNLOCK_HINT[persona] ?? "persona_locked");
    this.name = "PersonaLockedError";
  }
}
