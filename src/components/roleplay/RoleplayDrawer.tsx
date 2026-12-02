"use client";

import { useEffect, useState } from "react";

type Persona = "hotel_stranger" | "executive_suite" | "forbidden_ex";

type Message = {
  id: string;
  role: string;
  content: string;
  persona: string;
  voiceNoteStatus?: string | null;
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

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const res = await fetch("/api/roleplay/persona");
      const data = (await res.json()) as { disclosure?: string };
      if (data.disclosure) setDisclosure(data.disclosure);
      await refreshHistory();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sessionId]);

  async function refreshHistory() {
    const res = await fetch(
      `/api/roleplay/history?sessionId=${encodeURIComponent(sessionId)}&persona=${persona}`,
    );
    const data = (await res.json()) as {
      ok: boolean;
      messages?: Message[];
      session?: { roleplayTurnsRemaining?: number };
      disclosure?: string;
    };
    if (data.ok) {
      setMessages(data.messages ?? []);
      setTurnsRemaining(data.session?.roleplayTurnsRemaining ?? null);
      if (data.disclosure) setDisclosure(data.disclosure);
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
      setError(data.error ?? "persona_failed");
      return;
    }
    await refreshHistory();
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
      };
      if (!data.ok) {
        setError(data.error ?? "turn_failed");
        return;
      }
      setInput("");
      if (typeof data.turnsRemaining === "number") {
        setTurnsRemaining(data.turnsRemaining);
      }
      if (data.disclosure) setDisclosure(data.disclosure);
      await refreshHistory();
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <aside
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl"
      aria-label="Intertwined Roleplay"
    >
      <header className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">
            Intertwined Roleplay
          </p>
          <h2 className="text-lg font-semibold text-zinc-50">Chat with Elena</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-sm text-zinc-500 hover:text-zinc-200"
        >
          Close
        </button>
      </header>

      <div className="flex gap-2 overflow-x-auto border-b border-zinc-900 px-4 py-3">
        {(Object.keys(PERSONA_LABELS) as Persona[]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => void selectPersona(id)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs ${
              persona === id
                ? "bg-zinc-100 text-zinc-900"
                : "border border-zinc-700 text-zinc-300"
            }`}
          >
            {PERSONA_LABELS[id]}
          </button>
        ))}
      </div>

      {disclosure ? (
        <p className="border-b border-zinc-900 px-4 py-2 text-xs text-zinc-500">
          {disclosure}
        </p>
      ) : null}

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Start a consensual adult scene. Turns left:{" "}
            {turnsRemaining ?? "—"}
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg px-3 py-2 text-sm ${
                m.role === "user"
                  ? "ml-8 bg-zinc-800 text-zinc-100"
                  : "mr-8 bg-zinc-900 text-zinc-200"
              }`}
            >
              <p className="mb-1 text-[10px] uppercase tracking-wider text-zinc-500">
                {m.role === "user" ? "You" : "Elena"}
                {m.voiceNoteStatus ? ` · voice ${m.voiceNoteStatus}` : ""}
              </p>
              <p className="whitespace-pre-wrap">{m.content}</p>
            </div>
          ))
        )}
      </div>

      {error ? (
        <p className="px-4 text-sm text-rose-400">{error}</p>
      ) : null}

      <footer className="space-y-2 border-t border-zinc-800 p-4">
        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <input
            type="checkbox"
            checked={requestVoice}
            onChange={(e) => setRequestVoice(e.target.checked)}
          />
          Request voice note (RunPod HMAC)
        </label>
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
            className="flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-500"
          />
          <button
            type="button"
            disabled={busy || !input.trim()}
            onClick={() => void sendTurn()}
            className="rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 disabled:opacity-40"
          >
            Send
          </button>
        </div>
        <p className="text-xs text-zinc-600">
          Turns remaining: {turnsRemaining ?? "—"}
        </p>
      </footer>
    </aside>
  );
}
