import { NextResponse } from "next/server";
import { previewName } from "@/lib/namePreview";

/**
 * GET /api/names/preview?name=Devon
 * Tap-to-preview phonetic variants + CDN stem URLs (no mic).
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

  return NextResponse.json(result, { status: 200 });
}
