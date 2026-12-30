"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { ComplianceBar } from "@/components/compliance/ComplianceBar";
import { confirmAge, type AgeConfirmResult } from "@/lib/ageClient";
import { PaywallModal } from "@/components/player/PaywallModal";
import { DoorReveal } from "@/components/ui/DoorReveal";
import { Sheet } from "@/components/ui/Sheet";
import { siteConfig } from "@/config/siteConfig";
import { trackFunnelEventClient } from "@/lib/funnelAnalytics";
import { inWorldError, turnsLeftLabel } from "@/lib/inWorldCopy";
import {
  armPresenceFx,
  messageLandFeedback,
  setPresenceMuted,
  usePresenceMuted,
} from "@/lib/presenceFx";
import {
  DELIVERED_AFTER_MS,
  READ_AFTER_MS,
  receiptForHistory,
  typingHoldMs,
  type ReceiptState,
} from "@/lib/phonePresence";
import type { EscalationPublic } from "@/lib/escalationMeter";
import { EscalationMeter } from "./EscalationMeter";
import { Receipt, TypingIndicator } from "./PresenceBits";

type Persona = "hotel_stranger" | "executive_suite" | "forbidden_ex";

type Message = {
  id: string;
  role: string;
  content: string;
  persona: string;
  voiceNoteStatus?: string | null;
  voiceNoteUrl?: string | null;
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
  /** Set when the Phone was opened from a story choice (incoming-text banner). */
  handoff?: { persona: Persona; label: string } | null;
};

function withoutKey<T>(rec: Record<string, T>, key: string): Record<string, T> {
  const next = { ...rec };
  delete next[key];
  return next;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const PERSONA_LABELS: Record<Persona, string> = {
  hotel_stranger: "Hotel stranger",
  forbidden_ex: "Forbidden ex",
  executive_suite: "Executive suite",
};

/** Pill order follows Tension/Trust unlock order. */
const PERSONA_ORDER: Persona[] = [
  "hotel_stranger",
  "forbidden_ex",
  "executive_suite",
];

function WaveformIcon({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex h-4 items-end gap-[2px] ${active ? "opacity-100" : "opacity-60"}`}
      aria-hidden
    >
      {[3, 7, 5, 9, 4, 8, 3].map((h, i) => (
        <span
          key={i}
          className={`ah-wave-bar w-[2px] rounded-full bg-[rgba(232,184,125,0.9)] ${active ? "ah-wave-bar--live" : ""}`}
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
  handoff = null,
}: RoleplayDrawerProps) {
  const [persona, setPersona] = useState<Persona>("hotel_stranger");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [disclosure, setDisclosure] = useState("");
  const [turnsRemaining, setTurnsRemaining] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestVoice, setRequestVoice] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [cliffhanger, setCliffhanger] = useState<Cliffhanger | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [ageGateOpen, setAgeGateOpen] = useState(false);
  const [ageClickwrap, setAgeClickwrap] = useState(false);
  const [ageVerified, setAgeVerified] = useState(false);
  const [typing, setTyping] = useState(false);
  const [receipts, setReceipts] = useState<Record<string, ReceiptState>>({});
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [escalation, setEscalation] = useState<EscalationPublic | null>(null);
  const [unlockedPersonas, setUnlockedPersonas] = useState<Persona[]>([
    "hotel_stranger",
  ]);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const muted = usePresenceMuted();
  const threadEnd = useRef<HTMLDivElement | null>(null);

  const voiceCredits = siteConfig.roleplay.voiceNoteCredits;

  useEffect(() => {
    armPresenceFx();
  }, []);

  useEffect(() => {
    threadEnd.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, typing, cliffhanger]);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const res = await fetch(
        `/api/roleplay/persona?sessionId=${encodeURIComponent(sessionId)}`,
      );
      const data = (await res.json()) as {
        disclosure?: string;
        escalation?: EscalationPublic;
      };
      if (data.escalation) {
        setEscalation(data.escalation);
        setUnlockedPersonas(data.escalation.unlockedPersonas as Persona[]);
      }
      if (data.disclosure) setDisclosure(data.disclosure);
      if (handoff && handoff.persona !== persona) {
        await selectPersona(handoff.persona);
      } else {
        await refreshHistory();
      }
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
      escalation?: EscalationPublic;
      error?: string;
    };
    if (data.ok) {
      setMessages(data.messages ?? []);
      setTurnsRemaining(data.session?.roleplayTurnsRemaining ?? null);
      if (data.escalation) {
        setEscalation(data.escalation);
        setUnlockedPersonas(data.escalation.unlockedPersonas as Persona[]);
      }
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
    setError(null);
    if (!unlockedPersonas.includes(next)) {
      setError(
        next === "forbidden_ex"
          ? "Reach Intimate to unlock Forbidden ex."
          : next === "executive_suite"
            ? "Reach Room 412 Key to unlock Executive suite."
            : "That door is still locked.",
      );
      return;
    }
    setPersona(next);
    const res = await fetch("/api/roleplay/persona", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, persona: next }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      message?: string;
      escalation?: EscalationPublic;
    };
    if (!data.ok) {
      setError(
        data.error === "persona_locked"
          ? (data.message ?? "That door is still locked.")
          : inWorldError(data.error ?? "persona_failed"),
      );
      return;
    }
    if (data.escalation) {
      setEscalation(data.escalation);
      setUnlockedPersonas(data.escalation.unlockedPersonas as Persona[]);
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

    const tempId = `local_${Date.now()}`;
    const startedAt = Date.now();
    const setReceipt = (id: string, state: ReceiptState) =>
      setReceipts((r) => ({ ...r, [id]: state }));
    setMessages((m) => [
      ...m,
      { id: tempId, role: "user", content: message, persona },
    ]);
    setReceipt(tempId, "sent");
    setInput("");
    let typingStartedAt: number | null = null;
    const startTyping = () => {
      if (typingStartedAt === null) typingStartedAt = Date.now();
      setTyping(true);
    };
    const deliveredTimer = window.setTimeout(
      () => setReceipt(tempId, "delivered"),
      DELIVERED_AFTER_MS,
    );
    const readTimer = window.setTimeout(() => {
      setReceipt(tempId, "read");
      startTyping();
    }, READ_AFTER_MS);
    const stopTimers = () => {
      window.clearTimeout(deliveredTimer);
      window.clearTimeout(readTimer);
    };
    const rollback = () => {
      stopTimers();
      setTyping(false);
      setMessages((m) => m.filter((x) => x.id !== tempId));
      setReceipts((r) => withoutKey(r, tempId));
      setInput(message);
    };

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
        userMessage?: Message;
        assistantMessage?: Message;
        turnsRemaining?: number;
        disclosure?: string;
        cliffhanger?: Cliffhanger | null;
        escalation?: EscalationPublic;
        teaseLocked?: boolean;
        requires?: string;
      };
      if (!data.ok) {
        rollback();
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

      // Let the receipts play out even when the reply comes back instantly,
      // then hold "typing" for a beat proportional to the reply.
      const sinceSend = Date.now() - startedAt;
      if (sinceSend < READ_AFTER_MS) await sleep(READ_AFTER_MS - sinceSend);
      stopTimers();
      const realUserId = data.userMessage?.id ?? tempId;
      setReceipts((r) => ({ ...withoutKey(r, tempId), [realUserId]: "read" }));
      startTyping();
      const reply = data.assistantMessage?.content ?? "";
      const typedFor = Date.now() - (typingStartedAt ?? Date.now());
      await sleep(Math.max(0, typingHoldMs(reply) - typedFor));
      setTyping(false);

      if (data.userMessage && data.assistantMessage) {
        const assistant = data.assistantMessage;
        const user = data.userMessage;
        setMessages((m) => [
          ...m.filter((x) => x.id !== tempId && x.id !== user.id),
          user,
          assistant,
        ]);
        setFreshIds((f) => new Set(f).add(assistant.id));
        messageLandFeedback();
      }
      if (typeof data.turnsRemaining === "number") {
        setTurnsRemaining(data.turnsRemaining);
      }
      if (data.disclosure) setDisclosure(data.disclosure);
      if (data.cliffhanger) {
        setCliffhanger(data.cliffhanger);
        openTeasePaywall();
      }
      if (data.escalation) {
        setEscalation(data.escalation);
        setUnlockedPersonas(data.escalation.unlockedPersonas as Persona[]);
      }
      await refreshHistory();
    } catch {
      rollback();
      setError(inWorldError("turn_failed"));
    } finally {
      stopTimers();
      setTyping(false);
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

  const lastReceipt = receiptForHistory(messages, receipts);

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        label="Room 412 Phone"
        maxWidth={480}
        className="h-[88dvh]"
      >
        <header className="flex items-center justify-between border-b border-[rgba(232,184,125,0.14)] px-5 pb-3 pt-1">
          <div>
            <p className="hush-eyebrow flex items-center gap-2">
              <span className="hush-live-dot" aria-hidden />
              Room 412 Phone
            </p>
            <h2 className="hush-display text-[1.6rem] italic leading-tight">
              Chat with Elena
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPresenceMuted(!muted)}
              className="grid h-8 w-8 place-items-center rounded-full text-[rgba(244,236,228,0.5)] transition hover:text-[#f6dcb4]"
              aria-label={muted ? "Unmute message sounds" : "Mute message sounds"}
              aria-pressed={muted}
              title={muted ? "Sounds off" : "Sounds on"}
              data-testid="phone-mute-toggle"
              data-muted={muted ? "true" : "false"}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M2.5 6v4h2.6L8.5 12.8V3.2L5.1 6H2.5Z" />
                {muted ? (
                  <path d="m11 6 3.5 4M14.5 6 11 10" />
                ) : (
                  <>
                    <path d="M10.8 6.2a2.6 2.6 0 0 1 0 3.6" />
                    <path d="M12.6 4.6a5 5 0 0 1 0 6.8" />
                  </>
                )}
              </svg>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-3 py-1.5 text-xs uppercase tracking-[0.14em] text-[rgba(244,236,228,0.5)] transition hover:text-[#f6dcb4]"
            >
              Close
            </button>
          </div>
        </header>

        <EscalationMeter escalation={escalation} />

        <div className="flex gap-2 overflow-x-auto border-b border-[rgba(232,184,125,0.08)] px-5 py-3">
          {PERSONA_ORDER.map((id) => {
            const unlocked = unlockedPersonas.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => void selectPersona(id)}
                className={`ah-name-pill shrink-0 ${unlocked ? "" : "opacity-45"}`}
                data-selected={persona === id ? "true" : "false"}
                data-locked={unlocked ? "false" : "true"}
                aria-disabled={!unlocked}
                title={
                  unlocked
                    ? PERSONA_LABELS[id]
                    : id === "forbidden_ex"
                      ? "Reach Intimate to unlock"
                      : "Reach Room 412 Key to unlock"
                }
              >
                {PERSONA_LABELS[id]}
                {!unlocked ? " · locked" : ""}
              </button>
            );
          })}
        </div>

        {disclosure ? (
          <p className="border-b border-[rgba(232,184,125,0.08)] px-5 py-2 text-xs text-[rgba(244,236,228,0.42)]">
            {disclosure}
          </p>
        ) : null}

        <div
          className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4"
          data-testid="phone-thread"
        >
          {handoff ? (
            <p
              className="mx-auto w-fit rounded-full border border-[rgba(232,184,125,0.22)] bg-[rgba(6,3,8,0.4)] px-3 py-1 text-[10.5px] uppercase tracking-[0.16em] text-[#e8b87d]"
              data-testid="handoff-context"
            >
              {handoff.label}
            </p>
          ) : null}
          {messages.length === 0 ? (
            <p className="text-sm text-[rgba(244,236,228,0.5)]">
              {turnsRemaining === 0
                ? "Wait for Elena to say your name in Episode 1 — then you’ll get three free messages."
                : `Text Elena. ${turnsLeftLabel(turnsRemaining)}`}
            </p>
          ) : (
            messages.map((m) => (
                <motion.div
                  key={m.id}
                  initial={
                    freshIds.has(m.id) ? { opacity: 0, y: 10, scale: 0.97 } : false
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: "spring", damping: 24, stiffness: 340 }}
                  className={m.role === "user" ? "ml-8" : "mr-8"}
                  data-testid={m.role === "user" ? "msg-user" : "msg-elena"}
                >
                  <div
                    className={`rounded-2xl px-3 py-2 text-sm ${
                      m.role === "user"
                        ? "border border-[rgba(217,56,90,0.28)] bg-[rgba(217,56,90,0.16)] text-[#f6ecdf]"
                        : "border border-[rgba(232,184,125,0.1)] bg-[rgba(255,255,255,0.045)] text-[#f6ecdf]/85"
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
                    {m.role === "assistant" && m.voiceNoteUrl ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (playingVoiceId === m.id && voiceAudioRef.current) {
                            voiceAudioRef.current.pause();
                            setPlayingVoiceId(null);
                            return;
                          }
                          voiceAudioRef.current?.pause();
                          const a = new Audio(m.voiceNoteUrl!);
                          a.volume = 0.9;
                          a.onended = () => setPlayingVoiceId(null);
                          a.onerror = () => setPlayingVoiceId(null);
                          voiceAudioRef.current = a;
                          setPlayingVoiceId(m.id);
                          void a.play().catch(() => setPlayingVoiceId(null));
                        }}
                        className="mt-2 inline-flex items-center gap-2 rounded-full border border-[rgba(232,184,125,0.3)] bg-[rgba(232,184,125,0.1)] px-3 py-1 text-xs text-[#f6dcb4] transition hover:border-[rgba(232,184,125,0.6)]"
                      >
                        <WaveformIcon active={playingVoiceId === m.id} />
                        <span>
                          {playingVoiceId === m.id ? "Pause voice" : "Hear Elena"}
                        </span>
                      </button>
                    ) : null}
                  </div>
                  {lastReceipt?.id === m.id ? (
                    <Receipt state={lastReceipt.state} />
                  ) : null}
                </motion.div>
            ))
          )}

          {typing ? <TypingIndicator /> : null}

          {cliffhanger ? (
            <div className="ah-glass space-y-3 rounded-2xl p-4">
              <p className="hush-eyebrow !text-[10px]">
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
                className="hush-btn hush-btn--primary w-full py-3 text-sm"
              >
                Unlock Room 412
              </button>
            </div>
          ) : null}
          <div ref={threadEnd} />
        </div>

        {error ? <p className="px-5 text-sm text-[#ff8fa5]">{error}</p> : null}

        <footer className="space-y-2 border-t border-[rgba(232,184,125,0.14)] p-4">
          <button
            type="button"
            onClick={() => setRequestVoice((v) => !v)}
            className="flex w-full items-center gap-3 rounded-xl border border-[rgba(232,184,125,0.16)] bg-[rgba(6,3,8,0.45)] px-3 py-2.5 text-left text-xs text-[rgba(244,236,228,0.75)] transition hover:border-[rgba(232,184,125,0.4)]"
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
              className="flex-1 rounded-xl border border-[rgba(232,184,125,0.18)] bg-[rgba(6,3,8,0.55)] px-3.5 py-2.5 text-sm text-[#f6ecdf] outline-none focus:border-[rgba(232,184,125,0.6)] disabled:opacity-40"
            />
            <button
              type="button"
              disabled={
                busy ||
                !input.trim() ||
                (turnsRemaining === 0 && Boolean(cliffhanger))
              }
              onClick={() => void sendTurn()}
              className="hush-btn hush-btn--primary px-5 py-2.5 text-sm"
            >
              Send
            </button>
          </div>
          <p className="text-xs text-[rgba(244,236,228,0.32)]">{turnsLeftLabel(turnsRemaining)}</p>
        </footer>
        <ComplianceBar variant="overlay" />
      </Sheet>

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
          setReveal(true);
          void refreshHistory();
        }}
      />
      <DoorReveal show={reveal} onDone={() => setReveal(false)} />
    </>
  );
}
