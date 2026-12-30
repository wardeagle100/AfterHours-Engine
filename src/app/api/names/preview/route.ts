import { NextResponse } from "next/server";
import {
  ensureNameStemBaked,
  isElevenLabsConfigured,
} from "@/lib/elevenLabsTts";
import { previewName } from "@/lib/namePreview";
import {
  filterAvailableVariants,
  getAvailableNameStems,
} from "@/lib/nameStemAvailability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/names/preview?name=Devon
 * Tap-to-preview phonetic variants + CDN stem URLs (no mic).
 * 1. Serves pre-baked Bunny Storage stems immediately (`$0` TTS cost).
 * 2. On cache miss, when `ELEVENLABS_API_KEY` + `ELEVENLABS_VOICE_ID` are set,
 *    synthesizes the viewer's name once via ElevenLabs Flash v2.5 and writes it
 *    through to Bunny Storage `/stems/names/<key>.mp3`.
 * 3. Otherwise returns `variants: []` so visitors never tap a dead 404 pill.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const name = url.searchParams.get("name")?.trim() ?? "";

  if (!name) {
    return NextResponse.json(
      { ok: false, error: "name_required" },
      { status: 400 },
    );
  }

  const result = previewName(name);
  if (!result.ok) {
    return NextResponse.json(result, { status: 400 });
  }

  const available = await getAvailableNameStems();
  let variants = filterAvailableVariants(result.variants, available);

  if (
    variants.length === 0 &&
    result.variants.length > 0 &&
    isElevenLabsConfigured()
  ) {
    const primary = result.variants[0]!;
    const baked = await ensureNameStemBaked(
      primary.phoneticKey,
      primary.ttsSpelling,
    );
    if (baked.ok) {
      variants = [{ ...primary, previewUrl: baked.previewUrl }];
    }
  }

  return NextResponse.json({ ...result, variants }, { status: 200 });
}
