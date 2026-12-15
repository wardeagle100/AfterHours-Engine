/**
 * Room 412 Phone presence: typing pulse timing, delivery/read receipts,
 * message-land feedback rules, and the story → Phone handoff copy.
 *
 * Pure and dependency-free so the same rules are shared by the Phone drawer,
 * the incoming-text banner, the handoff API route and the tests.
 */

import type { RoleplayPersona } from "./roleplayEngine";

export type ReceiptState = "sent" | "delivered" | "read";

/** Receipt timeline, measured from the moment the viewer hits send. */
export const DELIVERED_AFTER_MS = 450;
export const READ_AFTER_MS = 1300;

export const TYPING_MIN_MS = 1500;
export const TYPING_MAX_MS = 2500;

/**
 * How long "Elena is typing…" stays up once she has read the message: longer
 * replies take longer to "type", clamped to 1.5–2.5s.
 */
export function typingHoldMs(reply: string): number {
  const len = reply.trim().length;
  return Math.min(TYPING_MAX_MS, Math.max(TYPING_MIN_MS, 1100 + len * 8));
}

/** Where the receipt should be at `elapsedMs` after send (reply not yet seen). */
export function receiptAt(elapsedMs: number): ReceiptState {
  if (elapsedMs >= READ_AFTER_MS) return "read";
  if (elapsedMs >= DELIVERED_AFTER_MS) return "delivered";
  return "sent";
}

export function receiptLabel(state: ReceiptState): string {
  if (state === "read") return "Read";
  if (state === "delivered") return "Delivered";
  return "Sending…";
}

/**
 * Receipts are only drawn on the viewer's latest message. A persisted last user
 * message that already has an Elena reply after it reads as "Read".
 */
export function receiptForHistory(
  messages: Array<{ id: string; role: string }>,
  live: Record<string, ReceiptState>,
): { id: string; state: ReceiptState } | null {
  let lastUser = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === "user") {
      lastUser = i;
      break;
    }
  }
  if (lastUser < 0) return null;
  const msg = messages[lastUser]!;
  const liveState = live[msg.id];
  if (liveState) return { id: msg.id, state: liveState };
  const answered = messages.slice(lastUser + 1).some((m) => m.role === "assistant");
  return answered ? { id: msg.id, state: "read" } : null;
}

export type FeedbackPrefs = {
  muted: boolean;
  /** The visitor has interacted with the page (browser autoplay policy). */
  userActivated: boolean;
  reducedMotion: boolean;
};

/** No audio before a user gesture, and never while muted. */
export function canPlayLandSound(p: FeedbackPrefs): boolean {
  return !p.muted && p.userActivated;
}

/** Haptics are motion: they honour mute, a prior gesture and reduced motion. */
export function canBuzz(p: FeedbackPrefs): boolean {
  return !p.muted && p.userActivated && !p.reducedMotion;
}

export const PRESENCE_MUTE_KEY = "hush412_phone_muted";

export type HandoffChoiceId = "took_key";

export type StoryHandoff = {
  choiceId: HandoffChoiceId;
  persona: RoleplayPersona;
  /** Short context chip shown at the top of the Phone thread. */
  contextLabel: string;
  /** The incoming text, also persisted as Elena's first message in the thread. */
  message: string;
};

/**
 * Story choices that hand the viewer over to the Phone. Keyed by the episode
 * graph's choice id; the server only accepts ids listed here, so a client can
 * never inject arbitrary text into Elena's thread. All copy is adult, fictional
 * and consensual (R-rated; Elena is 25+).
 */
const HANDOFFS: Record<HandoffChoiceId, StoryHandoff> = {
  took_key: {
    choiceId: "took_key",
    persona: "hotel_stranger",
    contextLabel: "From the story · You took the key",
    message:
      "You took the key. Room 412 — I'm already inside, and the door's unlocked. Come find me.",
  },
};

export function isHandoffChoice(choiceId: unknown): choiceId is HandoffChoiceId {
  return (
    typeof choiceId === "string" &&
    Object.prototype.hasOwnProperty.call(HANDOFFS, choiceId)
  );
}

export function getStoryHandoff(choiceId: unknown): StoryHandoff | null {
  return isHandoffChoice(choiceId) ? HANDOFFS[choiceId] : null;
}

/** Delay after the choice before the incoming text lands, so the cut plays first. */
export const HANDOFF_BANNER_DELAY_MS = 1400;
export const HANDOFF_BANNER_VISIBLE_MS = 9000;
