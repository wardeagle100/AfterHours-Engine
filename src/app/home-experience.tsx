"use client";

import { useEffect, useState } from "react";
import { StateHealthNotices } from "@/components/compliance/StateHealthNotices";
import { EpisodePlayer } from "@/components/player/EpisodePlayer";
import { RoleplayDrawer } from "@/components/roleplay/RoleplayDrawer";
import { FantasyDirectorDrawer } from "@/components/fantasy/FantasyDirectorDrawer";
import { siteConfig } from "@/config/siteConfig";
import { filterViewerName } from "@/config/compliance";

type BootSession = {
  sessionId: string;
  displayName: string;
  phoneticKey: string;
};

/**
 * Client shell: name gate → anonymous session → EpisodePlayer + drawers.
 */
export function HomeExperience() {
  const [nameInput, setNameInput] = useState("");
  const [session, setSession] = useState<BootSession | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [roleplayOpen, setRoleplayOpen] = useState(false);
  const [fantasyOpen, setFantasyOpen] = useState(false);
  const [booting, setBooting] = useState(false);

  useEffect(() => {
    const saved = window.sessionStorage.getItem("ah_session");
    if (saved) {
      try {
        setSession(JSON.parse(saved) as BootSession);
      } catch {
        window.sessionStorage.removeItem("ah_session");
      }
    }
  }, []);

  async function startSession() {
    setBootError(null);
    const filtered = filterViewerName(nameInput);
    if (!filtered.ok) {
      setBootError(`Name rejected (${filtered.reason}). Try another first name.`);
      return;
    }
    setBooting(true);
    try {
      const res = await fetch("/api/playback/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: filtered.normalized,
          phoneticKey: filtered.normalized.toLowerCase(),
          ttsSpelling: filtered.normalized,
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
        setBootError(data.error ?? "session_failed");
        return;
      }
      const boot: BootSession = {
        sessionId: data.session.sessionId,
        displayName: data.session.displayName,
        phoneticKey: data.session.phoneticKey,
      };
      window.sessionStorage.setItem("ah_session", JSON.stringify(boot));
      setSession(boot);
    } finally {
      setBooting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-12">
      <header className="space-y-3">
        <p className="text-sm uppercase tracking-[0.2em] text-zinc-500">
          {siteConfig.studio.name}
        </p>
        <h1 className="text-4xl font-semibold tracking-tight text-zinc-50">
          {siteConfig.series.title}
        </h1>
        <p className="text-lg text-zinc-400">
          Featuring {siteConfig.character.name} — fictional, 25+. Branching
          HLS scenes with spoken-name personalization.{" "}
          {siteConfig.compliance.syntheticDisclosure}
        </p>
      </header>

      <StateHealthNotices isLandingPage region={undefined} />

      {!session ? (
        <section className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-950/80 p-5">
          <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-500">
            Enter your name
          </h2>
          <p className="text-sm text-zinc-400">
            Tap-to-preview phonetics come later — for now we use your typed
            name. No microphone.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="First name"
              className="flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-500"
              onKeyDown={(e) => {
                if (e.key === "Enter") void startSession();
              }}
            />
            <button
              type="button"
              disabled={booting || !nameInput.trim()}
              onClick={() => void startSession()}
              className="rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 disabled:opacity-40"
            >
              {booting ? "Starting…" : "Start Episode 1"}
            </button>
          </div>
          {bootError ? (
            <p className="text-sm text-rose-400">{bootError}</p>
          ) : null}
        </section>
      ) : (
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
      )}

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
