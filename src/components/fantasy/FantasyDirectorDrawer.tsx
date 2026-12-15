"use client";

import { useEffect, useState } from "react";
import { ComplianceBar } from "@/components/compliance/ComplianceBar";
import { PaywallModal } from "@/components/player/PaywallModal";
import { Sheet } from "@/components/ui/Sheet";
import { confirmAge, type AgeConfirmResult } from "@/lib/ageClient";
import type { EscalationPublic } from "@/lib/escalationMeter";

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
 * Custom Fantasy Director drawer — storyboard credits (discounted at Room 412 Key),
 * poll status, optional from-roleplay distill path.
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
  const [ageGateOpen, setAgeGateOpen] = useState(false);
  const [escalation, setEscalation] = useState<EscalationPublic | null>(null);

  const storyboardCredits = escalation?.fantasyCosts.storyboard ?? 2;

  useEffect(() => {
    if (!open) return;
    void (async () => {
      try {
        const res = await fetch(
          `/api/roleplay/persona?sessionId=${encodeURIComponent(sessionId)}`,
        );
        const data = (await res.json()) as { escalation?: EscalationPublic };
        if (data.escalation) setEscalation(data.escalation);
      } catch {
        /* keep list prices */
      }
    })();
  }, [open, sessionId]);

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

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        label="Custom Fantasy Director"
        maxWidth={480}
        className="h-[88dvh]"
      >
        <header className="flex items-center justify-between border-b border-[rgba(232,184,125,0.14)] px-5 pb-3 pt-1">
          <div>
            <p className="hush-eyebrow">Direct Fantasy</p>
            <h2 className="hush-display text-[1.6rem] italic leading-tight">
              Director
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1.5 text-xs uppercase tracking-[0.14em] text-[rgba(244,236,228,0.5)] transition hover:text-[#f6dcb4]"
          >
            Close
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSource("prompt")}
              className="ah-name-pill"
              data-selected={source === "prompt" ? "true" : "false"}
            >
              New prompt ({storyboardCredits} credits)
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
              className="w-full rounded-2xl border border-[rgba(232,184,125,0.18)] bg-[rgba(6,3,8,0.55)] px-3.5 py-3 text-sm text-[#f6ecdf] outline-none placeholder:text-[rgba(244,236,228,0.32)] focus:border-[rgba(232,184,125,0.6)]"
            />
          ) : (
            <p className="text-sm text-[rgba(244,236,228,0.55)]">
              Distills your last 8 roleplay messages + active persona into the
              shared {storyboardCredits}-credit storyboard path
              {escalation?.fantasyDiscount ? " (Room 412 Key discount)" : ""}.
            </p>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void startStoryboard()}
            className="hush-btn hush-btn--primary hush-beam w-full py-3.5 text-sm"
          >
            {busy ? "Screening…" : "Generate storyboard"}
          </button>

          {typeof balance === "number" ? (
            <p className="text-xs text-[rgba(244,236,228,0.45)]">
              Credits left: {balance}
            </p>
          ) : null}

          {error ? <p className="text-sm text-[#ff8fa5]">{error}</p> : null}

          {job ? (
            <div className="ah-glass space-y-2 rounded-2xl p-3">
              <p className="text-sm text-[#f6ecdf]">
                <span className="text-[rgba(244,236,228,0.45)]">Job</span>{" "}
                {job.id.slice(0, 8)}…
              </p>
              <p className="text-sm text-[#f6ecdf]">
                <span className="text-[rgba(244,236,228,0.45)]">Status</span>{" "}
                {job.status}
              </p>
              {job.title ? (
                <p className="text-sm text-[#f6ecdf]">
                  <span className="text-[rgba(244,236,228,0.45)]">Title</span>{" "}
                  {job.title}
                </p>
              ) : null}
              {job.rejectionReason ? (
                <p className="text-sm text-[#ff8fa5]">{job.rejectionReason}</p>
              ) : null}
            </div>
          ) : null}
        </div>
        <ComplianceBar variant="overlay" />
      </Sheet>
      <PaywallModal
        open={ageGateOpen}
        reason="age_gate"
        sessionId={sessionId}
        ageClickwrap={false}
        onClose={() => setAgeGateOpen(false)}
        onAgeClickwrap={handleAgeConfirm}
        onUnlockStub={() => undefined}
      />
    </>
  );
}
