"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ComplianceBar } from "@/components/compliance/ComplianceBar";
import { confirmAge, type AgeConfirmResult } from "@/lib/ageClient";
import { PaywallModal } from "@/components/player/PaywallModal";
import { siteConfig } from "@/config/siteConfig";
import { trackFunnelEventClient } from "@/lib/funnelAnalytics";
import { inWorldError, turnsLeftLabel } from "@/lib/inWorldCopy";

type Persona = "hotel_stranger" | "executive_suite" | "forbidden_ex";

type Message = {
  id: string;
  role: string;
  content: string;
  persona: string;
  voiceNoteStatus?: string | null;
};

type Cliffhanger = {
  kind: "half_whisper" | "blurred_teaser";
  line: string;
  unlockRequired: true;
};

type RoleplayDrawerProps = {
  open: boolean;
  onClose: () => void;
  sessionId: string;
};

const PERSONA_LABELS: Record<Persona, string> = {
  hotel_stranger: "Hotel stranger",
  executive_suite: "Executive suite",
  forbidden_ex: "Forbidden ex",
};

function WaveformIcon({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex h-4 items-end gap-[2px] ${active ? "opacity-100" : "opacity-60"}`}
      aria-hidden
    >
      {[3, 7, 5, 9, 4, 8, 3].map((h, i) => (
        <span
          key={i}
          className={`ah-wave-bar w-[2px] rounded-full bg-[rgba(212,160,90,0.85)] ${active ? "ah-wave-bar--live" : ""}`}
          style={{ height: h, animationDelay: `${i * 70}ms` }}
        />
      ))}
    </span>
  );
}

export function RoleplayDrawer({
  open,
  onClose,
  sessionId,
}: RoleplayDrawerProps) {
  const [persona, setPersona] = useState<Persona>("hotel_stranger");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [disclosure, setDisclosure] = useState("");
  const [turnsRemaining, setTurnsRemaining] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestVoice, setRequestVoice] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [cliffhanger, setCliffhanger] = useState<Cliffhanger | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [ageGateOpen, setAgeGateOpen] = useState(false);
  const [ageClickwrap, setAgeClickwrap] = useState(false);
  const [ageVerified, setAgeVerified] = useState(false);

  const voiceCredits = siteConfig.roleplay.voiceNoteCredits;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const res = await fetch("/api/roleplay/persona");
      const data = (await res.json()) as { disclosure?: string };
      if (data.disclosure) setDisclosure(data.disclosure);
      await refreshHistory();
      await refreshSessionGates();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sessionId]);

  async function refreshSessionGates() {
    try {
      const res = await fetch(
        `/api/playback/session?sessionId=${encodeURIComponent(sessionId)}`,
      );
      const data = (await res.json()) as {
        ok: boolean;
        session?: {
          ageClickwrap?: boolean;
          ageVerified?: boolean;
          hasEntitlement?: boolean;
        };
      };
      if (data.ok && data.session) {
        setAgeClickwrap(Boolean(data.session.ageClickwrap));
        setAgeVerified(Boolean(data.session.ageVerified));
      }
    } catch {
      /* scaffold */
    }
  }

  async function refreshHistory() {
    const res = await fetch(
      `/api/roleplay/history?sessionId=${encodeURIComponent(sessionId)}&persona=${persona}`,
    );
    const data = (await res.json()) as {
      ok: boolean;
      messages?: Message[];
      session?: { roleplayTurnsRemaining?: number; teaseGranted?: boolean };
      disclosure?: string;
      error?: string;
    };
    if (data.ok) {
      setMessages(data.messages ?? []);
      setTurnsRemaining(data.session?.roleplayTurnsRemaining ?? null);
      if (data.disclosure) setDisclosure(data.disclosure);
      if (
        data.session?.teaseGranted &&
        (data.session.roleplayTurnsRemaining ?? 0) <= 0
      ) {
        setCliffhanger({
          kind: "half_whisper",
          line: "Elena locked her phone — unlock Room 412 access to keep texting.",
          unlockRequired: true,
        });
      }
    }
  }

  async function selectPersona(next: Persona) {
    setPersona(next);
    setError(null);
    const res = await fetch("/api/roleplay/persona", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, persona: next }),
    });
    const data = (await res.json()) as { ok: boolean; error?: string };
    if (!data.ok) {
      setError(inWorldError(data.error ?? "persona_failed"));
      return;
    }
    await refreshHistory();
  }

  function openTeasePaywall() {
    trackFunnelEventClient("turn_3_paywall_hit", {
      sessionKey: sessionId,
      meta: { surface: "room_412_phone" },
    });
    setPaywallOpen(true);
  }

  async function sendTurn() {
    const message = input.trim();
    if (!message || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/roleplay/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          message,
          persona,
          requestVoiceNote: requestVoice,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        turnsRemaining?: number;
        disclosure?: string;
        cliffhanger?: Cliffhanger | null;
        teaseLocked?: boolean;
        requires?: string;
      };
      if (!data.ok) {
        if (data.requires === "age_gate") {
          setAgeGateOpen(true);
          return;
        }
        setError(inWorldError(data.error ?? "turn_failed"));
        if (res.status === 402 || data.teaseLocked || data.requires === "paywall") {
          openTeasePaywall();
        }
        return;
      }
      setInput("");
      if (typeof data.turnsRemaining === "number") {
        setTurnsRemaining(data.turnsRemaining);
      }
      if (data.disclosure) setDisclosure(data.disclosure);
      if (data.cliffhanger) {
        setCliffhanger(data.cliffhanger);
        openTeasePaywall();
      }
      await refreshHistory();
    } finally {
      setBusy(false);
    }
  }

  async function patchSession(body: Record<string, unknown>) {
    await fetch("/api/playback/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, ...body }),
    });
    await refreshSessionGates();
  }

  /** Server-side 18+ clickwrap, then resend the blocked message automatically. */
  async function handleAgeConfirm(): Promise<AgeConfirmResult> {
    const result = await confirmAge(sessionId);
    if (!result.ok) return result;
    setAgeClickwrap(true);
    setAgeVerified(result.ageVerified);
    setAgeGateOpen(false);
    setError(null);
    if (input.trim()) await sendTurn();
    return result;
  }

  if (!open || !mounted) return null;

  return createPortal(
    <>
      <aside
        className="ah-drawer ah-glass fixed inset-y-0 right-0 z-50 flex w-full max-w-[400px] flex-col shadow-[0_0_80px_rgba(0,0,0,0.55)]"
        aria-label="Room 412 Phone"
      >
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-4">
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-[rgba(212,160,90,0.7)]">
              Room 412 Phone
            </p>
            <h2 className="font-[family-name:var(--font-display)] text-xl text-[#f7f2ea]">
              Chat with Elena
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

        <div className="flex gap-2 overflow-x-auto border-b border-white/5 px-4 py-3">
          {(Object.keys(PERSONA_LABELS) as Persona[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => void selectPersona(id)}
              className="ah-name-pill shrink-0"
              data-selected={persona === id ? "true" : "false"}
            >
              {PERSONA_LABELS[id]}
            </button>
          ))}
        </div>

        {disclosure ? (
          <p className="border-b border-white/5 px-4 py-2 text-xs text-white/40">
            {disclosure}
          </p>
        ) : null}

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <p className="text-sm text-white/40">
              {turnsRemaining === 0
                ? "Wait for Elena to say your name in Episode 1 — then you’ll get three free messages."
                : `Text Elena. ${turnsLeftLabel(turnsRemaining)}`}
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-2xl px-3 py-2 text-sm ${
                  m.role === "user"
                    ? "ml-8 bg-[rgba(196,60,60,0.18)] text-[#f4f0ea]"
                    : "mr-8 bg-white/5 text-[#f4f0ea]/80"
                }`}
              >
                <p className="mb-1 text-[10px] uppercase tracking-wider text-white/35">
                  {m.role === "user" ? "You" : "Elena"}
                  {m.voiceNoteStatus === "queued"
                    ? " · voice on the way"
                    : m.voiceNoteStatus === "ready"
                      ? " · voice note"
                      : ""}
                </p>
                <p
                  className={`whitespace-pre-wrap ${
                    cliffhanger?.kind === "blurred_teaser" &&
                    m.role === "assistant" &&
                    m.content.includes("blurred")
                      ? "ah-blur-tease"
                      : ""
                  }`}
                >
                  {m.content}
                </p>
              </div>
            ))
          )}

          {cliffhanger ? (
            <div className="ah-glass space-y-3 rounded-2xl p-4">
              <p className="text-[10px] uppercase tracking-[0.18em] text-[rgba(212,160,90,0.75)]">
                {cliffhanger.kind === "blurred_teaser"
                  ? "Locked teaser"
                  : "Half-whisper"}
              </p>
              <p
                className={`text-sm text-[#f4f0ea]/85 ${
                  cliffhanger.kind === "blurred_teaser" ? "ah-blur-tease" : ""
                }`}
              >
                {cliffhanger.line}
              </p>
              <button
                type="button"
                onClick={openTeasePaywall}
                className="w-full rounded-xl bg-gradient-to-r from-[#8f2e2e] to-[#c43c3c] px-4 py-2.5 text-sm font-medium text-white"
              >
                Unlock Room 412
              </button>
            </div>
          ) : null}
        </div>

        {error ? <p className="px-4 text-sm text-rose-300">{error}</p> : null}

        <footer className="space-y-2 border-t border-white/10 p-4">
          <button
            type="button"
            onClick={() => setRequestVoice((v) => !v)}
            className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-left text-xs text-white/70 transition hover:border-[rgba(212,160,90,0.35)]"
            data-active={requestVoice ? "true" : "false"}
            aria-pressed={requestVoice}
          >
            <WaveformIcon active={requestVoice} />
            <span className="flex-1">
              Send Voice Note ({voiceCredits} Credits)
            </span>
            <span className="text-[10px] uppercase tracking-wider text-white/35">
              {requestVoice ? "On" : "Off"}
            </span>
          </button>
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendTurn();
                }
              }}
              placeholder="Say something…"
              disabled={turnsRemaining === 0 && Boolean(cliffhanger)}
              className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-[#f4f0ea] outline-none focus:border-[rgba(212,160,90,0.45)] disabled:opacity-40"
            />
            <button
              type="button"
              disabled={
                busy ||
                !input.trim() ||
                (turnsRemaining === 0 && Boolean(cliffhanger))
              }
              onClick={() => void sendTurn()}
              className="rounded-xl bg-gradient-to-r from-[#8f2e2e] to-[#c43c3c] px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              Send
            </button>
          </div>
          <p className="text-xs text-white/30">{turnsLeftLabel(turnsRemaining)}</p>
        </footer>
        <ComplianceBar variant="overlay" />
      </aside>

      <PaywallModal
        open={paywallOpen || ageGateOpen}
        reason={ageGateOpen ? "age_gate" : "paywall"}
        variant="phone_tease"
        sessionId={sessionId}
        ageClickwrap={ageClickwrap}
        ageVerified={ageVerified}
        onClose={() => {
          setPaywallOpen(false);
          setAgeGateOpen(false);
        }}
        onAgeClickwrap={handleAgeConfirm}
        onUnlockStub={() => {
          void (async () => {
            await patchSession({ ageClickwrap: true, hasEntitlement: true });
            await confirmAge(sessionId);
          })();
          setPaywallOpen(false);
          setCliffhanger(null);
        }}
        onTwoFansUnlocked={(info) => {
          if (typeof info.turnsRemaining === "number") {
            setTurnsRemaining(info.turnsRemaining);
          }
          setPaywallOpen(false);
          setCliffhanger(null);
          setError(null);
          void refreshHistory();
        }}
      />
    </>,
    document.body,
  );
}
