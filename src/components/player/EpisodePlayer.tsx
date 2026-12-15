"use client";

import { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useAnimationControls,
  type Variants,
} from "framer-motion";
import type Hls from "hls.js";
import { PaywallModal, type PaywallReason } from "./PaywallModal";
import { MidnightDropsForm } from "@/components/ui/MidnightDrops";
import { DoorReveal } from "@/components/ui/DoorReveal";
import { voiceBus } from "@/lib/voiceBus";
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
  /** Fired after the server accepts a story choice (drives the Phone handoff). */
  onChoice?: (choiceId: string) => void;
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

const choiceList: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.1, delayChildren: 0.12 } },
};

const choiceItem: Variants = {
  hidden: { opacity: 0, y: 30, scale: 0.97 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: "spring", stiffness: 320, damping: 24 },
  },
};

/** Resolves when playback finishes (or fails / can't start / times out). */
function playToEnd(audio: HTMLAudioElement, timeoutMs = 20_000): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      audio.removeEventListener("ended", finish);
      audio.removeEventListener("error", finish);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    audio.addEventListener("ended", finish);
    audio.addEventListener("error", finish);
    audio.play().catch(finish);
  });
}

/**
 * Cinema EpisodePlayer — native controls hidden; the video frame is clear glass
 * over the living stage until a picture is actually live. Choices rise in over
 * the final ~2s; rain_bar_loop sits under the video. HLS / Bunny token path
 * preserved via signed hlsUrl from the playback API.
 */
export function EpisodePlayer({
  sessionId,
  slug = "room-412-ep-1",
  displayName,
  onChoice,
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
  const [live, setLive] = useState(false);
  const [reveal, setReveal] = useState(false);
  const sceneControls = useAnimationControls();
  const [paywall, setPaywall] = useState<{
    open: boolean;
    reason: PaywallReason;
    pendingNodeId?: string;
  }>({ open: false, reason: "paywall" });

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
    setLive(false);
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
    void sceneControls.start({
      opacity: [0, 1],
      scale: [1.03, 1],
      transition: { duration: 0.95, ease: [0.22, 1, 0.36, 1] },
    });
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
    if (!node) return;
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
  }, [node]);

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
    const onPicture = () => setLive(video.videoWidth > 0 && video.readyState >= 2);
    const onEmptied = () => setLive(false);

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
    video.addEventListener("loadeddata", onPicture);
    video.addEventListener("playing", onPicture);
    video.addEventListener("emptied", onEmptied);
    return () => {
      video.removeEventListener("loadeddata", onPicture);
      video.removeEventListener("playing", onPicture);
      video.removeEventListener("emptied", onEmptied);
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
        const untrack = voiceBus.track(audio);
        await playToEnd(audio);
        untrack();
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

    onChoice?.(choiceId);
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
  const completionVisible =
    showEndChoices && Boolean(node) && !node?.choices?.length;
  const chapter = node?.title ?? status;

  return (
    <MotionConfig reducedMotion="user">
      <section className="flex flex-1 flex-col gap-4">
        <header className="space-y-1.5 px-1">
          <p className="hush-eyebrow">Hush 412 · Episode 1</p>
          <h2 className="hush-display text-[2.1rem] italic leading-[1.02]">
            {episodeTitle}
          </h2>
          <p className="text-[13px] text-[rgba(244,236,228,0.5)]">
            Hi {displayName}
            <span className="mx-2 text-[rgba(232,184,125,0.4)]">·</span>
            {chapter}
          </p>
        </header>

        <div className="ah-video-frame mx-auto" data-live={live}>
          <motion.div
            className="absolute inset-0"
            animate={sceneControls}
            initial={false}
          >
            <video
              ref={videoRef}
              data-live={live}
              playsInline
              poster=""
              controls={false}
              controlsList="nodownload noplaybackrate noremoteplayback"
              disablePictureInPicture
              onClick={togglePlay}
            />
          </motion.div>

          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-40 transition-opacity duration-700"
            style={{
              opacity: live ? 1 : 0.55,
              background:
                "linear-gradient(to top, rgba(6,4,8,0.82), transparent)",
            }}
          />

          {!live && node ? (
            <div className="pointer-events-none absolute inset-x-5 top-6 z-10 hidden text-center lg:block">
              <p className="hush-eyebrow">Now entering</p>
              <p className="hush-display mt-1.5 text-[1.6rem] italic leading-tight">
                {node.title}
              </p>
            </div>
          ) : null}

          {!playing && !endChoicesVisible && !completionVisible ? (
            <button
              type="button"
              className="group absolute inset-0 z-20 flex items-end justify-center pb-28 lg:items-center lg:pb-0"
              onClick={togglePlay}
              aria-label="Play"
            >
              <span className="hush-glass hush-beam flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-full transition group-hover:scale-105 group-active:scale-95">
                <svg width="22" height="24" viewBox="0 0 22 24" fill="none" aria-hidden>
                  <path d="M4 2.6v18.8a1 1 0 0 0 1.5.86l15-9.4a1 1 0 0 0 0-1.72l-15-9.4A1 1 0 0 0 4 2.6Z" fill="#f6dcb4" />
                </svg>
              </span>
            </button>
          ) : null}

          <AnimatePresence>
            {endChoicesVisible && node ? (
              <motion.div
                key={`choices-${node.id}`}
                className="absolute inset-x-0 bottom-0 z-30 px-4 pb-24 pt-8 lg:pt-28"
                style={{
                  background:
                    "linear-gradient(to top, rgba(6,3,8,0.94) 20%, rgba(6,3,8,0.6) 65%, transparent)",
                }}
                variants={choiceList}
                initial="hidden"
                animate="show"
                exit={{ opacity: 0, transition: { duration: 0.25 } }}
                data-testid="choice-sheet"
              >
                <motion.p
                  variants={choiceItem}
                  className="hush-eyebrow mb-2 text-center lg:mb-3"
                >
                  Your Move
                </motion.p>
                <div className="flex flex-col gap-2 lg:gap-2.5">
                  {node.choices.map((c) => (
                    <motion.button
                      key={c.id}
                      type="button"
                      variants={choiceItem}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => void choose(c.id)}
                      className="hush-choice hush-beam"
                    >
                      {c.label}
                    </motion.button>
                  ))}
                </div>
              </motion.div>
            ) : null}

            {completionVisible ? (
              <motion.div
                key="completion"
                className="absolute inset-x-0 bottom-0 z-30 px-4 pb-24 pt-8 lg:pt-24"
                style={{
                  background:
                    "linear-gradient(to top, rgba(6,3,8,0.95) 30%, transparent)",
                }}
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 26 }}
                data-testid="episode-complete"
              >
                <div className="hush-glass rounded-2xl p-4">
                  <p className="hush-eyebrow">Tonight’s door closes</p>
                  <p className="hush-display mt-1 text-[1.5rem] italic leading-tight">
                    More at midnight
                  </p>
                  <p className="mb-3 mt-1 text-[13px] leading-relaxed text-[rgba(244,236,228,0.6)]">
                    The next drop opens Tuesday. Leave a way to reach you and
                    Elena will find you first.
                  </p>
                  <MidnightDropsForm sessionId={sessionId} compact />
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {error ? <p className="text-sm text-[#ff8fa5]">{error}</p> : null}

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
            setReveal(true);
            void clearGateAndRetry({});
          }}
        />
        <DoorReveal show={reveal} onDone={() => setReveal(false)} />
      </section>
    </MotionConfig>
  );
}
