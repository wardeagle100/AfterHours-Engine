"use client";

import { useEffect, useRef, useState } from "react";
import type Hls from "hls.js";
import { PaywallModal, type PaywallReason } from "./PaywallModal";
import { trackFunnelEventClient } from "@/lib/funnelAnalytics";
import { inWorldError } from "@/lib/inWorldCopy";
import { confirmAge, type AgeConfirmResult } from "@/lib/ageClient";

type PlaybackNode = {
  id: string;
  title: string;
  paywall: boolean;
  ratingTier: string;
  hlsUrl: string;
  ambientUrl: string;
  nameStemUrl: string;
  spliceCues: Array<{
    id: string;
    atSeconds: number;
    prefixUrl: string;
    suffixUrl: string;
  }>;
  choices: Array<{ id: string; label: string; nextNodeId: string }>;
};

type EpisodePlayerProps = {
  sessionId: string;
  slug?: string;
  displayName: string;
  onOpenRoleplay: () => void;
  onOpenFantasy: () => void;
};

type SessionSnapshot = {
  ageClickwrap: boolean;
  ageVerified: boolean;
  hasEntitlement: boolean;
  currentNodeId: string;
};

/** Map API / HTTP gate codes → PaywallModal reasons (403 then 402). */
function normalizeGateReason(
  raw: string | undefined,
  status?: number,
): PaywallReason | null {
  const key = (raw ?? "").toLowerCase();
  if (
    key === "clickwrap" ||
    key === "age_clickwrap" ||
    key === "click_wrap"
  ) {
    return "clickwrap";
  }
  if (
    key === "age_gate" ||
    key === "age_verification" ||
    key === "age-verification"
  ) {
    return "age_gate";
  }
  if (key === "paywall" || key === "payment" || key === "entitlement") {
    return "paywall";
  }
  if (status === 402) return "paywall";
  if (status === 403) return "clickwrap";
  return null;
}

/**
 * Cinema EpisodePlayer — native controls hidden; BAR INTRO full-bleed;
 * Order a drink / Take the key slide up over final ~2s; rain_bar_loop under video.
 * HLS / Bunny token path preserved via signed hlsUrl from playback API.
 */
export function EpisodePlayer({
  sessionId,
  slug = "room-412-ep-1",
  displayName,
  onOpenRoleplay,
  onOpenFantasy,
}: EpisodePlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const ambientRef = useRef<HTMLAudioElement | null>(null);
  const firedCues = useRef<Set<string>>(new Set());
  const teaseGrantedRef = useRef(false);

  const [node, setNode] = useState<PlaybackNode | null>(null);
  const [episodeTitle, setEpisodeTitle] = useState("Room 412 — Part 1");
  const [session, setSession] = useState<SessionSnapshot>({
    ageClickwrap: false,
    ageVerified: false,
    hasEntitlement: false,
    currentNodeId: "bar_intro",
  });
  const [status, setStatus] = useState<string>("Loading scene…");
  const [error, setError] = useState<string | null>(null);
  const [showEndChoices, setShowEndChoices] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [paywall, setPaywall] = useState<{
    open: boolean;
    reason: PaywallReason;
    pendingNodeId?: string;
  }>({ open: false, reason: "paywall" });

  const isBarIntro = node?.id === "bar_intro";

  function openGate(reason: PaywallReason, pendingNodeId?: string) {
    setPaywall({
      open: true,
      reason,
      pendingNodeId: pendingNodeId ?? paywall.pendingNodeId,
    });
    setStatus(
      reason === "clickwrap"
        ? "Confirm age to continue"
        : reason === "age_gate"
          ? "Age verification required"
          : "Unlock Room 412",
    );
  }

  async function loadNode(nodeId?: string) {
    setError(null);
    setShowEndChoices(false);
    setStatus("Fetching playback…");
    const qs = new URLSearchParams({
      slug,
      sessionId,
      ...(nodeId ? { nodeId } : {}),
    });
    const res = await fetch(`/api/playback/episode?${qs}`);
    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      requires?: string;
      episode?: { title: string };
      node?: PlaybackNode;
      session?: SessionSnapshot | null;
    };

    if (!data.ok) {
      const reason = normalizeGateReason(
        data.requires ?? data.error,
        res.status,
      );
      if (reason) {
        openGate(reason, data.node?.id ?? nodeId);
        return;
      }
      setError(inWorldError(data.error ?? "playback_failed"));
      return;
    }

    setPaywall((p) => ({ ...p, open: false, pendingNodeId: undefined }));
    setEpisodeTitle(data.episode?.title ?? episodeTitle);
    if (data.session) setSession(data.session);
    setNode(data.node ?? null);
    firedCues.current.clear();
    setStatus(data.node?.title ?? "Ready");
  }

  useEffect(() => {
    void loadNode();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount / session change
  }, [sessionId, slug]);

  // HLS attach — preserve Bunny token URL from API.
  useEffect(() => {
    const video = videoRef.current;
    const hlsUrl = node?.hlsUrl;
    if (!video || !hlsUrl) return;
    const sourceUrl: string = hlsUrl;

    let cancelled = false;

    async function attach() {
      const HlsCtor = (await import("hls.js")).default;
      if (cancelled || !video) return;

      hlsRef.current?.destroy();
      hlsRef.current = null;

      if (HlsCtor.isSupported()) {
        const hls = new HlsCtor({
          enableWorker: true,
          lowLatencyMode: false,
        });
        hlsRef.current = hls;
        hls.loadSource(sourceUrl);
        hls.attachMedia(video);
        hls.on(HlsCtor.Events.ERROR, (_e, data) => {
          if (data.fatal) {
            setStatus("Signal soft — choices still work");
            // Scaffold / missing CDN: still surface end choices.
            setShowEndChoices(true);
          }
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = sourceUrl;
      } else {
        setStatus("This browser can’t play the reel");
        setShowEndChoices(true);
      }
    }

    void attach();
    return () => {
      cancelled = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [node]);

  // Ambient rain_bar_loop (or room tone) under video — never replaces HLS.
  useEffect(() => {
    const ambientUrl = node?.ambientUrl;
    if (!ambientUrl) return;

    const prev = ambientRef.current;
    if (prev) {
      prev.pause();
      prev.src = "";
      ambientRef.current = null;
    }

    const audio = new Audio(ambientUrl);
    audio.loop = true;
    audio.volume = 0.35;
    ambientRef.current = audio;

    const tryPlay = () => {
      void audio.play().catch(() => undefined);
    };
    tryPlay();

    return () => {
      audio.pause();
      audio.src = "";
      if (ambientRef.current === audio) ambientRef.current = null;
    };
  }, [node?.ambientUrl, node?.id]);

  // Scaffold fallback: if media never reports duration, reveal choices.
  useEffect(() => {
    if (!node?.choices?.length) return;
    const handle = window.setTimeout(() => {
      const video = videoRef.current;
      if (!video) {
        setShowEndChoices(true);
        return;
      }
      if (!Number.isFinite(video.duration) || video.duration === 0) {
        setShowEndChoices(true);
      }
    }, 12_000);
    return () => window.clearTimeout(handle);
  }, [node?.id, node?.choices?.length]);

  // Splice cues + end-choice window (~final 2s) + name-say → 3-turn tease.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !node) return;

    const onTime = () => {
      const t = video.currentTime;
      const dur = video.duration;
      if (Number.isFinite(dur) && dur > 0 && t >= Math.max(0, dur - 2)) {
        setShowEndChoices(true);
      }

      for (const cue of node.spliceCues) {
        if (firedCues.current.has(cue.id)) continue;
        if (t >= cue.atSeconds) {
          firedCues.current.add(cue.id);
          void playSplice(cue.prefixUrl, node.nameStemUrl, cue.suffixUrl);
          // Elena says their name → grant 3 free Phone turns (once).
          if (!teaseGrantedRef.current) {
            teaseGrantedRef.current = true;
            void grantTeaseAfterNameSay();
          }
        }
      }
    };

    const onEnded = () => {
      setShowEndChoices(true);
      setPlaying(false);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);

    async function grantTeaseAfterNameSay() {
      try {
        await fetch("/api/roleplay/tease", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            source: "ep1_name_splice",
          }),
        });
      } catch {
        /* isolate / network — Phone will still cold-start until retry */
      }
    }

    video.addEventListener("timeupdate", onTime);
    video.addEventListener("ended", onEnded);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    return () => {
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
    };
  }, [node, sessionId]);

  async function playSplice(
    prefixUrl: string,
    nameUrl: string,
    suffixUrl: string,
  ) {
    try {
      for (const url of [prefixUrl, nameUrl, suffixUrl]) {
        const audio = new Audio(url);
        audio.volume = 0.85;
        await audio.play().catch(() => undefined);
      }
    } catch {
      /* CDN stems may be missing in scaffold */
    }
  }

  async function choose(choiceId: string) {
    setStatus("Advancing…");
    trackFunnelEventClient("ep1_choice_clicked", {
      sessionKey: sessionId,
      choiceId,
      meta: { nodeId: node?.id ?? null },
    });
    const res = await fetch("/api/playback/choice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        slug,
        choiceId,
        fromNodeId: node?.id,
      }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      requires?: PaywallReason;
      nextNodeId?: string;
    };

    if (!data.ok) {
      const reason = normalizeGateReason(
        data.requires ?? data.error,
        res.status,
      );
      if (reason) {
        openGate(reason, data.nextNodeId);
        return;
      }
      setError(inWorldError(data.error ?? "choice_failed"));
      return;
    }

    if (data.nextNodeId) {
      await loadNode(data.nextNodeId);
    }
  }

  async function patchSession(body: Record<string, unknown>) {
    const res = await fetch("/api/playback/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, ...body }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      session?: SessionSnapshot;
    };
    if (data.ok && data.session) {
      setSession(data.session);
    }
    return data;
  }

  /**
   * Server-side 18+ clickwrap, then resume the blocked action (the node the
   * viewer was trying to enter) without a second click.
   */
  async function handleAgeConfirm(): Promise<AgeConfirmResult> {
    const result = await confirmAge(sessionId);
    if (!result.ok) return result;
    setSession((s) => ({
      ...s,
      ageClickwrap: true,
      ageVerified: result.ageVerified,
    }));
    await loadNode(paywall.pendingNodeId);
    return result;
  }

  /** Clear current gate then reload — next 403/402 opens in-place. */
  async function clearGateAndRetry(body: Record<string, unknown>) {
    const pending = paywall.pendingNodeId;
    await patchSession(body);
    if (pending) {
      await loadNode(pending);
    }
  }

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => undefined);
      void ambientRef.current?.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }

  const endChoicesVisible =
    showEndChoices && Boolean(node?.choices?.length);

  return (
    <section className="flex flex-1 flex-col gap-3">
      {!isBarIntro ? (
        <div className="space-y-1 pr-2">
          <p className="text-[10px] uppercase tracking-[0.22em] text-[rgba(212,160,90,0.65)]">
            Now playing
          </p>
          <h2 className="font-[family-name:var(--font-display)] text-2xl leading-tight text-[#f7f2ea]">
            {episodeTitle}
          </h2>
          <p className="text-sm text-[rgba(244,240,234,0.5)]">
            Hi {displayName}
            <span className="mx-1.5 text-white/20">·</span>
            {node?.title ?? status}
          </p>
        </div>
      ) : null}

      <div
        className={`ah-video-frame ${isBarIntro ? "ah-video-frame--cinema" : ""}`}
      >
        <video
          ref={videoRef}
          className="bg-black"
          playsInline
          poster=""
          // Cinema: hide native scrubber / volume / download menu
          controls={false}
          controlsList="nodownload noplaybackrate noremoteplayback"
          disablePictureInPicture
          onClick={togglePlay}
        />

        {/* Soft brand mark for BAR INTRO full-bleed */}
        {isBarIntro ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/55 via-black/15 to-transparent px-4 pb-16 pt-4">
            <p className="text-[10px] uppercase tracking-[0.28em] text-[rgba(212,160,90,0.8)]">
              AfterHours
            </p>
            <p className="mt-1 font-[family-name:var(--font-display)] text-2xl text-[#f7f2ea]">
              {episodeTitle}
            </p>
            <p className="mt-0.5 text-xs text-white/45">
              Hi {displayName} · hotel bar
            </p>
          </div>
        ) : null}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 to-transparent" />

        {/* Tap-to-play affordance when paused */}
        {!playing && !endChoicesVisible ? (
          <button
            type="button"
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/25"
            onClick={togglePlay}
            aria-label="Play"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/25 bg-black/50 text-white backdrop-blur-md">
              ▶
            </span>
          </button>
        ) : null}

        {/* Order a drink / Take the key — slide up over final ~2s */}
        {node?.choices?.length ? (
          <div
            className={`ah-choice-sheet ${endChoicesVisible ? "ah-choice-sheet--open" : ""}`}
            aria-hidden={!endChoicesVisible}
          >
            <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-[rgba(212,160,90,0.75)]">
              Your move
            </p>
            <div className="flex flex-col gap-2">
              {node.choices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={!endChoicesVisible}
                  onClick={() => void choose(c.id)}
                  className="rounded-2xl border border-white/15 bg-black/55 px-4 py-3.5 text-left text-sm font-medium text-[#f4f0ea] backdrop-blur-md transition hover:border-[rgba(212,160,90,0.45)] hover:bg-black/70"
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {error ? <p className="text-sm text-rose-300">{error}</p> : null}

      {!isBarIntro && node && !node.choices?.length ? (
        <p className="text-sm text-[rgba(244,240,234,0.4)]">
          End of seeded Episode 1 graph for this branch.
        </p>
      ) : null}

      <div className="mt-1 flex gap-2">
        <button
          type="button"
          onClick={onOpenRoleplay}
          className="ah-hud-pill flex-1 justify-center"
        >
          Room 412 Phone
        </button>
        <button
          type="button"
          onClick={onOpenFantasy}
          className="ah-hud-pill flex-1 justify-center"
        >
          Direct Fantasy
        </button>
      </div>

      <PaywallModal
        open={paywall.open}
        reason={paywall.reason}
        sessionId={sessionId}
        onClose={() => setPaywall((p) => ({ ...p, open: false }))}
        ageClickwrap={session.ageClickwrap}
        ageVerified={session.ageVerified}
        onAgeClickwrap={handleAgeConfirm}
        onUnlockStub={() => {
          void (async () => {
            await patchSession({ ageClickwrap: true, hasEntitlement: true });
            await confirmAge(sessionId);
            await clearGateAndRetry({});
          })();
        }}
        onTwoFansUnlocked={() => {
          void clearGateAndRetry({});
        }}
      />
    </section>
  );
}
