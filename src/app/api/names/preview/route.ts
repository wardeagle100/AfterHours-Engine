import { NextResponse } from "next/server";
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
 * Filters variants against live Bunny Storage stems so visitors never see dead
 * 404 pills for unbaked names.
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
  const variants = filterAvailableVariants(result.variants, available);

  return NextResponse.json({ ...result, variants }, { status: 200 });
}
