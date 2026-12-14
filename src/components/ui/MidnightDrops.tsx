"use client";

import { useState } from "react";
import { inWorldError } from "@/lib/inWorldCopy";

const fieldClass =
  "w-full rounded-xl border border-[rgba(232,184,125,0.18)] bg-[rgba(6,3,8,0.55)] px-3.5 py-2.5 text-sm text-[#f6ecdf] outline-none transition placeholder:text-[rgba(244,236,228,0.32)] focus:border-[rgba(232,184,125,0.6)]";

type Props = {
  sessionId: string;
  compact?: boolean;
};

/** Episode 2 Tuesday-drop opt-in. Only mounted in the completion card or drawer. */
export function MidnightDropsForm({ sessionId, compact = false }: Props) {
  const [email, setEmail] = useState("");
  const [telegram, setTelegram] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit() {
    if (!email.trim() && !telegram.trim()) {
      setStatus({ ok: false, text: "Leave an email or a Telegram handle." });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/session/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          email: email.trim() || undefined,
          telegramHandle: telegram.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      setStatus(
        data.ok
          ? { ok: true, text: "You’re on the list. Elena will find you Tuesday." }
          : { ok: false, text: inWorldError(data.error ?? "contact_failed") },
      );
    } catch {
      setStatus({ ok: false, text: inWorldError("contact_failed") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className={compact ? "grid gap-2.5" : "grid gap-2.5 sm:grid-cols-2"}>
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          aria-label="Email"
          className={fieldClass}
        />
        <input
          value={telegram}
          onChange={(e) => setTelegram(e.target.value)}
          placeholder="@telegram"
          aria-label="Telegram handle"
          className={fieldClass}
        />
      </div>
      <button
        type="submit"
        disabled={busy}
        className="hush-btn hush-btn--ghost w-full py-3 text-[0.85rem]"
      >
        {busy ? "Saving…" : "Save my place"}
      </button>
      {status ? (
        <p
          role="status"
          className={`text-center text-[13px] ${status.ok ? "text-[rgba(232,184,125,0.95)]" : "text-[#ff8fa5]"}`}
        >
          {status.text}
        </p>
      ) : null}
    </form>
  );
}
