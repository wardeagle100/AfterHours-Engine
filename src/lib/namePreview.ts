/**
 * Tap-to-preview phonetic variants for onboarding (no microphone).
 */

import { filterViewerName } from "@/config/compliance";
import { resolveNameStemUrl } from "./playbackUrls";

export type NamePreviewVariant = {
  phoneticKey: string;
  label: string;
  ttsSpelling: string;
  previewUrl: string;
};

export type NamePreviewResult =
  | {
      ok: true;
      name: string;
      variants: NamePreviewVariant[];
    }
  | {
      ok: false;
      error: string;
      reason?: string;
    };

/** Simple orthographic / spoken variants for tap-to-preview. */
export function buildPhoneticVariants(normalized: string): string[] {
  const base = normalized.trim();
  const lower = base.toLowerCase();

  // Known seed fallbacks — avoid emitting unbaked generic splits like "ba-by".
  if (lower === "baby" || lower === "beybee" || lower === "bey-bee") {
    return ["baby", "bey-bee"];
  }

  const keys = new Set<string>([lower]);

  // Hyphenated syllable guess for short names (e.g. devon → dev-on)
  if (/^[a-z]+$/i.test(base) && base.length >= 3 && base.length <= 8) {
    const mid = Math.ceil(base.length / 2);
    const a = base.slice(0, mid).toLowerCase();
    const b = base.slice(mid).toLowerCase();
    if (a && b) {
      keys.add(`${a}-${b}`);
      // Common soft vowel rewrite for "a"/"e" leading second syllable
      if (b.startsWith("a") || b.startsWith("e") || b.startsWith("i")) {
        keys.add(`${a.replace(/a/g, "ey").replace(/e(?!$)/g, "ey")}-${b}`);
      }
    }
  }

  return [...keys].slice(0, 4);
}

export function previewName(rawName: string): NamePreviewResult {
  const filtered = filterViewerName(rawName);
  if (!filtered.ok) {
    return {
      ok: false,
      error: "name_rejected",
      reason: filtered.reason,
    };
  }

  const variants = buildPhoneticVariants(filtered.normalized).map((phoneticKey) => {
    const ttsSpelling = phoneticKey.includes("-")
      ? phoneticKey.split("-").join(" ")
      : phoneticKey;
    return {
      phoneticKey,
      label: phoneticKey,
      ttsSpelling,
      previewUrl: resolveNameStemUrl(phoneticKey),
    };
  });

  return {
    ok: true,
    name: filtered.normalized,
    variants,
  };
}
