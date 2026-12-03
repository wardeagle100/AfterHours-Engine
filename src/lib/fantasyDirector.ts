import {
  CLIENT_SAFE_LLM_ERROR,
  assertOkLlmResponse,
  resolveStoryboardLlmApiKey,
  resolveStoryboardLlmBaseUrl,
  resolveStoryboardLlmModel,
} from "./llmConfig";

const HARD_BLOCK_PATTERNS = [
  /\b(underage|minor|teen|schoolgirl|high\s*school|child|loli|barely\s*legal)\b/i,
  /\b(force[ds]?|rape|non-?consensual|drugged|asleep|unconscious|blackmail|coerc)\b/i,
  /\b(incest|step-?(mom|sister|daughter|dad|brother)|blood\s*relative)\b/i,
  /\b(blood|gore|knife|chok(e|ing)\s*unconscious|scat|bestiality|animal)\b/i,
];

/** Exported for unit tests — do not log matched tokens. */
export { HARD_BLOCK_PATTERNS };

export interface GeneratedSceneSpec {
  scene_index: 1 | 2 | 3;
  flux_image_prompt: string;
  wan_motion_prompt: string;
  dialogue_prefix: string;
  dialogue_suffix: string;
}

export interface StoryboardDecision {
  allowed: boolean;
  rejection_reason: string | null;
  title: string;
  scenes: GeneratedSceneSpec[];
}

export function preScreenFantasyPrompt(rawPrompt: string): string | null {
  const trimmed = rawPrompt.trim();
  if (trimmed.length < 12 || trimmed.length > 600) {
    return "Describe your scenario in 1 to 3 sentences (12–600 characters).";
  }
  for (const pattern of HARD_BLOCK_PATTERNS) {
    if (pattern.test(trimmed)) {
      return "Prompt contains restricted themes. Keep scenarios strictly consensual and 25+ adult fictional.";
    }
  }
  return null;
}

export async function buildFantasyStoryboard(
  userPrompt: string,
  chosenName: string,
): Promise<StoryboardDecision> {
  const preBlock = preScreenFantasyPrompt(userPrompt);
  if (preBlock) {
    return { allowed: false, rejection_reason: preBlock, title: "", scenes: [] };
  }

  const baseUrl = resolveStoryboardLlmBaseUrl();
  const apiKey = resolveStoryboardLlmApiKey();
  const model = resolveStoryboardLlmModel();

  if (!apiKey) {
    console.error("[fantasyDirector] missing STORYBOARD_LLM_API_KEY / XAI_API_KEY");
    throw new Error(CLIENT_SAFE_LLM_ERROR);
  }

  const systemPrompt = `You are the compliance gate and cinematic storyboard director for an adult interactive POV series starring "Elena" (fictional 28-year-old woman, LoRA token "elena_ah_v1", dark wavy hair, warm olive skin, subtle collarbone tattoo).
HARD COMPLIANCE RULES:
1. Reject immediately (allowed=false) if the request references ANY real celebrity, public figure, influencer, real person's name/likeness, youth/school tropes, non-consensual acts, intoxication/sleep, incest/family tropes, violence, or illegal acts.
2. Otherwise set allowed=true and expand the user's fantasy into a 3-scene first-person POV arc (Scene 1: atmospheric anticipation, Scene 2: escalation, Scene 3: climax).
3. Every flux_image_prompt MUST start with "elena_ah_v1, 28yo woman, first-person POV," and describe lighting, wardrobe, setting, and framing.
4. LIP-SYNC FRAMING RULE: Frame shots as intimate eye-contact before speaking, ear-whisper close-ups, or over-the-shoulder POV so spoken audio splices never clash with visible lip syllables.
5. Split spoken lines around the viewer's name ("${chosenName}") into short dialogue_prefix and dialogue_suffix strings (do NOT include the viewer's name inside prefix or suffix).`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.5,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "fantasy_storyboard",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["allowed", "rejection_reason", "title", "scenes"],
            properties: {
              allowed: { type: "boolean" },
              rejection_reason: { type: ["string", "null"] },
              title: { type: "string" },
              scenes: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: [
                    "scene_index",
                    "flux_image_prompt",
                    "wan_motion_prompt",
                    "dialogue_prefix",
                    "dialogue_suffix",
                  ],
                  properties: {
                    scene_index: { type: "integer", enum: [1, 2, 3] },
                    flux_image_prompt: { type: "string" },
                    wan_motion_prompt: { type: "string" },
                    dialogue_prefix: { type: "string" },
                    dialogue_suffix: { type: "string" },
                  },
                },
              },
            },
          },
        },
      },
    }),
  });

  await assertOkLlmResponse(res, CLIENT_SAFE_LLM_ERROR, "fantasyDirector");

  const data = (await res.json()) as {
    choices: Array<{ message: { content: string } }>;
  };
  return JSON.parse(data.choices[0].message.content) as StoryboardDecision;
}
