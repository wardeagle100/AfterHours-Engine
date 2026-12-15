import { getStoryHandoff, type StoryHandoff } from "./phonePresence";
import {
  assertRoleplayAgeGate,
  type RoleplayMessage,
  type RoleplayStore,
} from "./roleplayEngine";

export type HandoffResult =
  | { ok: true; created: boolean; message: RoleplayMessage; handoff: StoryHandoff }
  | { ok: false; error: "invalid_choice" };

function newId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `rp_${Date.now()}_${Math.random().toString(16).slice(2)}`
  );
}

/**
 * Story → Phone handoff: persist Elena's incoming text for a whitelisted video
 * choice as the first assistant message of the matching persona thread, so the
 * Phone opens with the choice in its history (and in the LLM's recent window).
 *
 * Free, idempotent per session+choice, spends no turn or credit. Regulated
 * geos still need server-side age verification (RoleplayAgeGateError); the
 * turn meter and paywall remain the only way to actually keep texting.
 */
export async function recordStoryHandoff(
  store: RoleplayStore,
  sessionId: string,
  choiceId: unknown,
): Promise<HandoffResult> {
  const handoff = getStoryHandoff(choiceId);
  if (!handoff) return { ok: false, error: "invalid_choice" };

  const session = await store.lockSession(sessionId);
  assertRoleplayAgeGate(session);

  const existing = (
    await store.listMessages(sessionId, { persona: handoff.persona, limit: 200 })
  ).find((m) => m.role === "assistant" && m.content === handoff.message);
  if (existing) return { ok: true, created: false, message: existing, handoff };

  const message = await store.insertMessage({
    id: newId(),
    sessionId,
    persona: handoff.persona,
    role: "assistant",
    content: handoff.message,
    voiceNoteJobId: null,
    voiceNoteCdnPath: null,
    voiceNoteStatus: null,
    creditReferenceKey: null,
    createdAt: new Date(),
  });
  return { ok: true, created: true, message, handoff };
}
