"use client";

import { useEffect, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { MidnightDropsForm } from "@/components/ui/MidnightDrops";
import type { EscalationPublic } from "@/lib/escalationMeter";

type Props = {
  open: boolean;
  onClose: () => void;
  sessionId: string;
};

/** Credits balance, what they buy, and the collapsible Midnight Drops opt-in. */
export function CreditsSheet({ open, onClose, sessionId }: Props) {
  const [balance, setBalance] = useState<number | null>(null);
  const [escalation, setEscalation] = useState<EscalationPublic | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const [sessionRes, personaRes] = await Promise.all([
          fetch(`/api/playback/session?sessionId=${encodeURIComponent(sessionId)}`),
          fetch(`/api/roleplay/persona?sessionId=${encodeURIComponent(sessionId)}`),
        ]);
        const sessionData = (await sessionRes.json()) as {
          ok: boolean;
          session?: { creditBalance?: number };
        };
        const personaData = (await personaRes.json()) as {
          ok?: boolean;
          escalation?: EscalationPublic;
        };
        if (cancelled) return;
        if (sessionData.ok && typeof sessionData.session?.creditBalance === "number") {
          setBalance(sessionData.session.creditBalance);
        }
        if (personaData.escalation) setEscalation(personaData.escalation);
      } catch {
        /* balance row simply stays hidden */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, sessionId]);

  const storyboard = escalation?.fantasyCosts.storyboard ?? 2;
  const animate = escalation?.fantasyCosts.animate ?? 8;
  const spend: Array<[string, string]> = [
    ["Phone voice note", "2 credits"],
    [
      "Fantasy storyboard",
      escalation?.fantasyDiscount
        ? `${storyboard} credits (Room 412 Key)`
        : `${storyboard} credits`,
    ],
    [
      "Animate a scene",
      escalation?.fantasyDiscount
        ? `${animate} credits (Room 412 Key)`
        : `${animate} credits`,
    ],
  ];

  return (
    <Sheet open={open} onClose={onClose} label="Credits" maxWidth={440} scrim="light">
      <div className="space-y-5 overflow-y-auto px-6 pb-7 pt-2" data-testid="credits-sheet">
        <div>
          <p className="hush-eyebrow">Credits</p>
          <h2 className="hush-display mt-2 text-[2rem] italic leading-[1.05]">
            Your balance
          </h2>
          {balance !== null ? (
            <p className="mt-3 flex items-baseline gap-2">
              <span className="hush-display text-5xl text-[#e8b87d]">{balance}</span>
              <span className="text-sm text-[rgba(244,236,228,0.55)]">credits</span>
            </p>
          ) : null}
          {escalation?.fantasyDiscount ? (
            <p className="mt-2 text-[12.5px] text-[#e8b87d]" data-testid="fantasy-discount-note">
              Room 412 Key unlocked — fantasy storyboard and animate cost less.
            </p>
          ) : null}
        </div>

        <ul className="divide-y divide-[rgba(232,184,125,0.12)] rounded-2xl border border-[rgba(232,184,125,0.14)] bg-[rgba(6,3,8,0.4)] text-sm">
          {spend.map(([what, cost]) => (
            <li key={what} className="flex items-center justify-between px-4 py-3">
              <span className="text-[rgba(244,236,228,0.8)]">{what}</span>
              <span className="text-[rgba(232,184,125,0.9)]">{cost}</span>
            </li>
          ))}
        </ul>

        <details className="group rounded-2xl border border-[rgba(232,184,125,0.14)] bg-[rgba(6,3,8,0.4)]">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3.5">
            <span>
              <span className="hush-eyebrow block">Midnight Drops</span>
              <span className="mt-0.5 block text-[13px] text-[rgba(244,236,228,0.6)]">
                Be first through the door when Episode 2 lands.
              </span>
            </span>
            <svg
              className="shrink-0 text-[#e8b87d] transition group-open:rotate-180"
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden
            >
              <path d="m3.5 6 4.5 4.5L12.5 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <div className="px-4 pb-4 pt-1">
            <MidnightDropsForm sessionId={sessionId} compact />
          </div>
        </details>
      </div>
    </Sheet>
  );
}
