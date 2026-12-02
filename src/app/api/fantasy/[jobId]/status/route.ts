import { NextResponse } from "next/server";
import { getScaffoldFantasyJobStore } from "@/lib/fantasyStoreSingleton";

/**
 * GET /api/fantasy/[jobId]/status — poll fantasy job for drawers / UI.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await context.params;
  if (!jobId) {
    return NextResponse.json(
      { ok: false, error: "missing_jobId" },
      { status: 400 },
    );
  }

  const job = await getScaffoldFantasyJobStore().get(jobId);
  if (!job) {
    return NextResponse.json(
      { ok: false, error: "job_not_found" },
      { status: 404 },
    );
  }

  return NextResponse.json({
    ok: true,
    job: {
      id: job.id,
      status: job.status,
      title: job.title,
      rejectionReason: job.rejectionReason,
      episodeId: job.episodeId,
      creditsReserved: job.creditsReserved,
      scenes: job.scenes,
      sceneArtifacts: job.sceneArtifacts,
      updatedAt: job.updatedAt.toISOString(),
    },
  });
}
