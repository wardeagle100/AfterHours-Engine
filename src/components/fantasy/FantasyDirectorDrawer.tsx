"use client";

import { useEffect, useState } from "react";

type FantasyDirectorDrawerProps = {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  chosenName: string;
  phoneticKey: string;
};

type JobPoll = {
  id: string;
  status: string;
  title: string | null;
  rejectionReason: string | null;
  scenes: unknown[];
};

/**
 * Custom Fantasy Director drawer — storyboard (2 credits), poll status,
 * optional from-roleplay distill path.
 */
export function FantasyDirectorDrawer({
  open,
  onClose,
  sessionId,
  chosenName,
  phoneticKey,
}: FantasyDirectorDrawerProps) {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<JobPoll | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [source, setSource] = useState<"prompt" | "roleplay">("prompt");

  useEffect(() => {
    if (!open || !job?.id) return;
    if (
      job.status === "completed" ||
      job.status === "failed" ||
      job.status === "rejected" ||
      job.status === "awaiting_approval"
    ) {
      return;
    }

    const timer = setInterval(() => {
      void pollJob(job.id);
    }, 2000);
    return () => clearInterval(timer);
  }, [open, job?.id, job?.status]);

  async function pollJob(jobId: string) {
    const res = await fetch(`/api/fantasy/${encodeURIComponent(jobId)}/status`);
    const data = (await res.json()) as { ok: boolean; job?: JobPoll };
    if (data.ok && data.job) {
      setJob(data.job);
    }
  }

  async function startStoryboard() {
    setBusy(true);
    setError(null);
    try {
      const endpoint =
        source === "roleplay"
          ? "/api/fantasy/from-roleplay"
          : "/api/fantasy/storyboard";
      const body =
        source === "roleplay"
          ? {
              sessionId,
              chosenName,
              phoneticKey,
              ttsSpelling: chosenName,
            }
          : {
              sessionId,
              userPrompt: prompt.trim(),
              chosenName,
              phoneticKey,
              ttsSpelling: chosenName,
            };

      if (source === "prompt" && prompt.trim().length < 12) {
        setError("Describe your scenario in at least a sentence.");
        return;
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        jobId?: string;
        status?: string;
        title?: string;
        scenes?: unknown[];
        balanceCredits?: number;
      };

      if (!data.ok) {
        setError(data.error ?? "storyboard_failed");
        return;
      }

      if (typeof data.balanceCredits === "number") {
        setBalance(data.balanceCredits);
      }
      setJob({
        id: data.jobId!,
        status: data.status ?? "rendering_storyboard",
        title: data.title ?? null,
        rejectionReason: null,
        scenes: data.scenes ?? [],
      });
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <aside
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl"
      aria-label="Custom Fantasy Director"
    >
      <header className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">
            Custom Fantasy
          </p>
          <h2 className="text-lg font-semibold text-zinc-50">Director</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-sm text-zinc-500 hover:text-zinc-200"
        >
          Close
        </button>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSource("prompt")}
            className={`rounded-full px-3 py-1 text-xs ${
              source === "prompt"
                ? "bg-zinc-100 text-zinc-900"
                : "border border-zinc-700 text-zinc-300"
            }`}
          >
            New prompt (2 credits)
          </button>
          <button
            type="button"
            onClick={() => setSource("roleplay")}
            className={`rounded-full px-3 py-1 text-xs ${
              source === "roleplay"
                ? "bg-zinc-100 text-zinc-900"
                : "border border-zinc-700 text-zinc-300"
            }`}
          >
            From roleplay
          </button>
        </div>

        {source === "prompt" ? (
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={5}
            placeholder="Consensual romantic-erotic POV with Elena…"
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-500"
          />
        ) : (
          <p className="text-sm text-zinc-400">
            Distills your last 8 roleplay messages + active persona into the
            shared 2-credit storyboard path.
          </p>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void startStoryboard()}
          className="w-full rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 disabled:opacity-40"
        >
          {busy ? "Screening…" : "Generate storyboard"}
        </button>

        {typeof balance === "number" ? (
          <p className="text-xs text-zinc-500">Credits left: {balance}</p>
        ) : null}

        {error ? <p className="text-sm text-rose-400">{error}</p> : null}

        {job ? (
          <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
            <p className="text-sm text-zinc-200">
              <span className="text-zinc-500">Job</span> {job.id.slice(0, 8)}…
            </p>
            <p className="text-sm text-zinc-200">
              <span className="text-zinc-500">Status</span> {job.status}
            </p>
            {job.title ? (
              <p className="text-sm text-zinc-200">
                <span className="text-zinc-500">Title</span> {job.title}
              </p>
            ) : null}
            {job.rejectionReason ? (
              <p className="text-sm text-rose-400">{job.rejectionReason}</p>
            ) : null}
            <p className="text-xs text-zinc-600">
              Polling `/api/fantasy/[jobId]/status`
            </p>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
