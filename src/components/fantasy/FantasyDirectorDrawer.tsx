"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ComplianceBar } from "@/components/compliance/ComplianceBar";
import { PaywallModal } from "@/components/player/PaywallModal";
import { confirmAge, type AgeConfirmResult } from "@/lib/ageClient";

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
  const [mounted, setMounted] = useState(false);
  const [ageGateOpen, setAgeGateOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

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
        requires?: string;
        jobId?: string;
        status?: string;
        title?: string;
        scenes?: unknown[];
        balanceCredits?: number;
      };

      if (!data.ok) {
        if (data.requires === "age_gate") {
          setAgeGateOpen(true);
          return;
        }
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

  /** Server-side 18+ clickwrap, then rerun the blocked request automatically. */
  async function handleAgeConfirm(): Promise<AgeConfirmResult> {
    const result = await confirmAge(sessionId);
    if (!result.ok) return result;
    setAgeGateOpen(false);
    await startStoryboard();
    return result;
  }

  if (!open || !mounted) return null;

  return createPortal(
    <aside
      className="ah-drawer ah-glass fixed inset-y-0 right-0 z-50 flex w-full max-w-[400px] flex-col shadow-[0_0_80px_rgba(0,0,0,0.55)]"
      aria-label="Custom Fantasy Director"
    >
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-[rgba(212,160,90,0.7)]">
            Direct Fantasy
          </p>
          <h2 className="font-[family-name:var(--font-display)] text-xl text-[#f7f2ea]">
            Director
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-sm text-white/40 hover:text-white/80"
        >
          Close
        </button>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSource("prompt")}
            className="ah-name-pill"
            data-selected={source === "prompt" ? "true" : "false"}
          >
            New prompt (2 credits)
          </button>
          <button
            type="button"
            onClick={() => setSource("roleplay")}
            className="ah-name-pill"
            data-selected={source === "roleplay" ? "true" : "false"}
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
            className="w-full rounded-2xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-[#f4f0ea] outline-none focus:border-[rgba(212,160,90,0.45)]"
          />
        ) : (
          <p className="text-sm text-white/45">
            Distills your last 8 roleplay messages + active persona into the
            shared 2-credit storyboard path.
          </p>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void startStoryboard()}
          className="w-full rounded-2xl bg-gradient-to-r from-[#8f2e2e] to-[#c43c3c] px-4 py-3 text-sm font-medium text-white disabled:opacity-40"
        >
          {busy ? "Screening…" : "Generate storyboard"}
        </button>

        {typeof balance === "number" ? (
          <p className="text-xs text-white/40">Credits left: {balance}</p>
        ) : null}

        {error ? <p className="text-sm text-rose-300">{error}</p> : null}

        {job ? (
          <div className="ah-glass space-y-2 rounded-2xl p-3">
            <p className="text-sm text-[#f4f0ea]">
              <span className="text-white/40">Job</span> {job.id.slice(0, 8)}…
            </p>
            <p className="text-sm text-[#f4f0ea]">
              <span className="text-white/40">Status</span> {job.status}
            </p>
            {job.title ? (
              <p className="text-sm text-[#f4f0ea]">
                <span className="text-white/40">Title</span> {job.title}
              </p>
            ) : null}
            {job.rejectionReason ? (
              <p className="text-sm text-rose-300">{job.rejectionReason}</p>
            ) : null}
          </div>
        ) : null}
      </div>
      <ComplianceBar variant="overlay" />
      <PaywallModal
        open={ageGateOpen}
        reason="age_gate"
        sessionId={sessionId}
        ageClickwrap={false}
        onClose={() => setAgeGateOpen(false)}
        onAgeClickwrap={handleAgeConfirm}
        onUnlockStub={() => undefined}
      />
    </aside>,
    document.body,
  );
}
