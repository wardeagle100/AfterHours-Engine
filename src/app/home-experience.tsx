"use client";

import { useEffect, useState } from "react";
import { StateHealthNotices } from "@/components/compliance/StateHealthNotices";
import { EpisodePlayer } from "@/components/player/EpisodePlayer";
import { RoleplayDrawer } from "@/components/roleplay/RoleplayDrawer";
import { FantasyDirectorDrawer } from "@/components/fantasy/FantasyDirectorDrawer";
import { siteConfig } from "@/config/siteConfig";
import { filterViewerName } from "@/config/compliance";
import {
  captureAttributionInBrowser,
  readStoredAttribution,
} from "@/lib/attribution";
import { trackFunnelEventClient } from "@/lib/funnelAnalytics";
import { inWorldError } from "@/lib/inWorldCopy";
import { confirmAge } from "@/lib/ageClient";

type BootSession = {
  sessionId: string;
  displayName: string;
  phoneticKey: string;
};

type PreviewVariant = {
  phoneticKey: string;
  label: string;
  previewUrl: string;
};

/**
 * Luxury 9:16 cinema shell: name gate → EpisodePlayer + HUD + drawers.
 */
export function HomeExperience() {
  const [nameInput, setNameInput] = useState("");
  const [session, setSession] = useState<BootSession | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [roleplayOpen, setRoleplayOpen] = useState(false);
  const [fantasyOpen, setFantasyOpen] = useState(false);
  const [booting, setBooting] = useState(false);
  const [contactEmail, setContactEmail] = useState("");
  const [telegram, setTelegram] = useState("");
  const [contactStatus, setContactStatus] = useState<string | null>(null);
  const [variants, setVariants] = useState<PreviewVariant[]>([]);
  const [selectedPhonetic, setSelectedPhonetic] = useState<string | null>(null);
  const [creditsLabel] = useState("—");

  useEffect(() => {
    captureAttributionInBrowser(window.location.search);
    const saved = window.sessionStorage.getItem("ah_session");
    if (saved) {
      try {
        setSession(JSON.parse(saved) as BootSession);
      } catch {
        window.sessionStorage.removeItem("ah_session");
      }
    }
  }, []);

  useEffect(() => {
    const q = nameInput.trim();
    if (q.length < 2) {
      setVariants([]);
      setSelectedPhonetic(null);
      return;
    }
    const handle = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(
            `/api/names/preview?name=${encodeURIComponent(q)}`,
          );
          const data = (await res.json()) as {
            ok: boolean;
            variants?: PreviewVariant[];
          };
          if (data.ok && data.variants?.length) {
            setVariants(data.variants);
            setSelectedPhonetic(data.variants[0]?.phoneticKey ?? null);
          } else {
            setVariants([]);
            setSelectedPhonetic(null);
          }
        } catch {
          setVariants([]);
        }
      })();
    }, 250);
    return () => window.clearTimeout(handle);
  }, [nameInput]);

  async function playPreview(url: string, phoneticKey?: string) {
    trackFunnelEventClient("name_preview_played", {
      sessionKey: session?.sessionId ?? null,
      meta: {
        phoneticKey: phoneticKey ?? "unknown",
      },
    });
    try {
      const audio = new Audio(url);
      audio.volume = 0.9;
      await audio.play();
    } catch {
      /* stem may 404 for unbaked keys */
    }
  }

  async function startSession() {
    setBootError(null);
    const filtered = filterViewerName(nameInput);
    if (!filtered.ok) {
      setBootError(`Name rejected (${filtered.reason}). Try another first name.`);
      return;
    }
    setBooting(true);
    try {
      const attrs = readStoredAttribution();
      const phoneticKey =
        selectedPhonetic || filtered.normalized.toLowerCase();
      const res = await fetch("/api/playback/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: filtered.normalized,
          phoneticKey,
          ttsSpelling: filtered.normalized,
          referredByCode: attrs.referredByCode,
          utmSource: attrs.utmSource,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        session?: {
          sessionId: string;
          displayName: string;
          phoneticKey: string;
        };
      };
      if (!data.ok || !data.session) {
        setBootError(inWorldError(data.error ?? "session_failed"));
        return;
      }
      const boot: BootSession = {
        sessionId: data.session.sessionId,
        displayName: data.session.displayName,
        phoneticKey: data.session.phoneticKey,
      };
      // 18+ is confirmed at the door, so verified guests never hit a mid-story
      // modal. A failure here just leaves the standalone modal as the fallback.
      await confirmAge(boot.sessionId);
      window.sessionStorage.setItem("ah_session", JSON.stringify(boot));
      setSession(boot);
    } finally {
      setBooting(false);
    }
  }

  async function submitContact() {
    if (!session) return;
    setContactStatus(null);
    const res = await fetch("/api/session/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: session.sessionId,
        email: contactEmail || undefined,
        telegramHandle: telegram || undefined,
      }),
    });
    const data = (await res.json()) as { ok: boolean; error?: string };
    if (!data.ok) {
      setContactStatus(inWorldError(data.error ?? "contact_failed"));
      return;
    }
    setContactStatus("Saved — Episode 2 Tuesday drop opt-in recorded.");
  }

  return (
    <div className="relative mx-auto flex min-h-[100dvh] max-w-[480px] flex-col px-3 py-6 sm:py-10">
      <div className="ah-cinema ah-fade-up flex min-h-[min(92dvh,860px)] flex-col">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-[rgba(196,60,60,0.12)] to-transparent" />

        {/* Floating HUD */}
        <div className="absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
          <span className="ah-hud-pill">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--amber)]" />
            Credits {creditsLabel}
          </span>
          <button
            type="button"
            className="ah-hud-pill pointer-events-auto"
            data-active={roleplayOpen ? "true" : "false"}
            onClick={() => {
              if (!session) return;
              setFantasyOpen(false);
              setRoleplayOpen(true);
            }}
          >
            Room 412 Phone
          </button>
          <button
            type="button"
            className="ah-hud-pill pointer-events-auto"
            data-active={fantasyOpen ? "true" : "false"}
            onClick={() => {
              if (!session) return;
              setRoleplayOpen(false);
              setFantasyOpen(true);
            }}
          >
            Direct Fantasy
          </button>
        </div>

        <div className="relative z-10 flex flex-1 flex-col px-4 pb-5 pt-6">
          <header className="mb-5 pr-24">
            <p className="font-[family-name:var(--font-body)] text-[11px] uppercase tracking-[0.28em] text-[rgba(212,160,90,0.75)]">
              {siteConfig.studio.name}
            </p>
            <h1 className="mt-1 font-[family-name:var(--font-display)] text-4xl font-semibold leading-none tracking-tight text-[#f7f2ea] sm:text-5xl">
              {siteConfig.series.title}
            </h1>
            <p className="mt-2 max-w-[18rem] text-sm leading-relaxed text-[rgba(244,240,234,0.55)]">
              Featuring {siteConfig.character.name} · fictional 25+ · vertical
              cinema
            </p>
          </header>

          <div className="mb-4">
            <StateHealthNotices isLandingPage region={undefined} />
          </div>

          {!session ? (
            <section className="ah-glass mt-auto space-y-4 rounded-3xl p-5">
              <div>
                <h2 className="font-[family-name:var(--font-display)] text-2xl text-[#f7f2ea]">
                  Enter your name
                </h2>
                <p className="mt-1 text-sm text-[rgba(244,240,234,0.5)]">
                  Tap a phonetic pill to preview. No microphone.
                </p>
              </div>
              <input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="First name"
                className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-[#f4f0ea] outline-none placeholder:text-white/30 focus:border-[rgba(212,160,90,0.5)]"
                onKeyDown={(e) => {
                  if (e.key === "Enter") void startSession();
                }}
              />
              {variants.length ? (
                <div className="flex flex-wrap gap-2">
                  {variants.map((v) => (
                    <button
                      key={v.phoneticKey}
                      type="button"
                      className="ah-name-pill"
                      data-selected={
                        selectedPhonetic === v.phoneticKey ? "true" : "false"
                      }
                      onClick={() => {
                        setSelectedPhonetic(v.phoneticKey);
                        void playPreview(v.previewUrl, v.phoneticKey);
                      }}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              ) : null}
              <button
                type="button"
                disabled={booting || !nameInput.trim()}
                onClick={() => void startSession()}
                className="w-full rounded-2xl bg-gradient-to-r from-[#8f2e2e] to-[#c43c3c] px-4 py-3.5 text-sm font-medium tracking-wide text-white shadow-[0_12px_40px_rgba(196,60,60,0.28)] transition enabled:hover:brightness-110 disabled:opacity-40"
              >
                {booting ? "Opening Room 412…" : "Enter Room 412 (18+)"}
              </button>
              <p className="text-center text-[11px] leading-snug text-white/40">
                By entering you confirm you are {siteConfig.compliance.viewerMinimumAge} or older. Fictional
                adult characters, AI-generated.
              </p>
              {bootError ? (
                <p role="alert" className="text-sm text-rose-300">{bootError}</p>
              ) : null}
            </section>
          ) : (
            <div className="flex flex-1 flex-col gap-4">
              <EpisodePlayer
                sessionId={session.sessionId}
                displayName={session.displayName}
                onOpenRoleplay={() => {
                  setFantasyOpen(false);
                  setRoleplayOpen(true);
                }}
                onOpenFantasy={() => {
                  setRoleplayOpen(false);
                  setFantasyOpen(true);
                }}
              />

              <section className="ah-glass space-y-3 rounded-3xl p-4">
                <h2 className="text-[11px] font-medium uppercase tracking-[0.2em] text-[rgba(212,160,90,0.7)]">
                  Episode 2 Tuesday drop
                </h2>
                <div className="flex flex-col gap-2">
                  <input
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="Email"
                    className="rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-sm text-[#f4f0ea] outline-none focus:border-[rgba(212,160,90,0.45)]"
                  />
                  <input
                    value={telegram}
                    onChange={(e) => setTelegram(e.target.value)}
                    placeholder="@telegram"
                    className="rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-sm text-[#f4f0ea] outline-none focus:border-[rgba(212,160,90,0.45)]"
                  />
                  <button
                    type="button"
                    onClick={() => void submitContact()}
                    className="rounded-xl border border-white/15 px-4 py-2 text-sm text-[#f4f0ea] hover:border-[rgba(212,160,90,0.4)]"
                  >
                    Save opt-in
                  </button>
                </div>
                {contactStatus ? (
                  <p className="text-sm text-[rgba(244,240,234,0.55)]">
                    {contactStatus}
                  </p>
                ) : null}
              </section>
            </div>
          )}
        </div>
      </div>

      {session ? (
        <>
          <RoleplayDrawer
            open={roleplayOpen}
            onClose={() => setRoleplayOpen(false)}
            sessionId={session.sessionId}
          />
          <FantasyDirectorDrawer
            open={fantasyOpen}
            onClose={() => setFantasyOpen(false)}
            sessionId={session.sessionId}
            chosenName={session.displayName}
            phoneticKey={session.phoneticKey}
          />
        </>
      ) : null}
    </div>
  );
}
