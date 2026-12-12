/**
 * Map developer / HTTP error codes to in-world Room 412 copy.
 * Keep Elena / series voice; never surface scaffold jargon to the viewer.
 */

const COPY: Record<string, string> = {
  session_not_found:
    "Elena locked her phone — unlock Room 412 access to keep texting.",
  session_failed:
    "The bar lights flickered. Try your name again.",
  session_isolation:
    "Wrong keycard. Start again from the lobby.",
  missing_sessionId:
    "Elena locked her phone — unlock Room 412 access to keep texting.",
  missing_fields: "Say something first — she's waiting.",
  invalid_json: "Signal dropped for a second. Try again.",
  invalid_persona: "That door isn't open yet.",
  invalid_choice: "That moment already passed.",
  episode_not_found: "That night hasn't been written yet.",
  playback_failed: "The reel skipped. Tap to try again.",
  choice_failed: "She hesitated — try another move.",
  turn_failed: "Her typing stalled. Try again in a moment.",
  persona_failed: "She switched rooms. Pick another vibe.",
  contact_failed: "Couldn't save that — try again.",
  no_turns: "Elena locked her phone — unlock Room 412 access to keep texting.",
  "No roleplay turns remaining.":
    "Elena locked her phone — unlock Room 412 access to keep texting.",
  age_gate: "Confirm you're old enough before she unlocks the rest.",
  paywall: "Unlock Room 412 to keep going.",
  clickwrap: "Confirm your age to step closer.",
  compliance_block:
    "She pulls back — keep it consensual, adult, and fictional.",
  insufficient_credits:
    "Not enough credits for that voice note. Top up to hear her whisper.",
  name_required: "She needs a first name to find you in the dark.",
};

/** Cliffhanger lines after free Turn 3. */
export const TEASE_CLIFFHANGERS = [
  {
    kind: "half_whisper" as const,
    line: "Her voice drops to a half-whisper — then the line goes soft. Unlock Room 412 to hear the rest.",
  },
  {
    kind: "blurred_teaser" as const,
    line: "A blurred photo lands… then locks. Unlock Room 412 to clear the glass.",
  },
];

export function pickTeaseCliffhanger(seed?: string): (typeof TEASE_CLIFFHANGERS)[number] {
  if (!seed) return TEASE_CLIFFHANGERS[0]!;
  const idx =
    Math.abs(
      [...seed].reduce((acc, ch) => acc + ch.charCodeAt(0), 0),
    ) % TEASE_CLIFFHANGERS.length;
  return TEASE_CLIFFHANGERS[idx]!;
}

export function inWorldError(code: string | null | undefined): string {
  if (!code?.trim()) {
    return "Something slipped in the rain. Try again.";
  }
  const key = code.trim();
  if (COPY[key]) return COPY[key]!;
  // Prefix match for InsufficientCreditsError messages
  if (/insufficient credits/i.test(key)) {
    return COPY.insufficient_credits!;
  }
  if (/no roleplay turns/i.test(key)) {
    return COPY.no_turns!;
  }
  // Already human prose from compliance / LLM paths
  if (/\s/.test(key) && !/^[a-z0-9_]+$/i.test(key)) {
    return key;
  }
  return "Elena locked her phone — unlock Room 412 access to keep texting.";
}

export function turnsLeftLabel(turns: number | null): string {
  if (turns === null) return "Signal warming up…";
  if (turns <= 0) {
    return "Elena locked her phone — unlock to keep texting.";
  }
  if (turns === 1) return "One free whisper left tonight.";
  return `${turns} free messages left before she locks her phone.`;
}
