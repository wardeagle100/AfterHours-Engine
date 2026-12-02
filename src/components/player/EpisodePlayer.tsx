"use client";

import { useEffect, useRef, useState } from "react";
import type Hls from "hls.js";
import { PaywallModal, type PaywallReason } from "./PaywallModal";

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
 * HLS EpisodePlayer (hls.js 1.7.4) + choice graph + paywall gate.
 * Ambient / splice scheduling uses HTMLAudioElement stubs when WebAudio blocked.
 * Explicit nodes: 403 clickwrap / age verification → 402 payment, seamless.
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
  const firedCues = useRef<Set<string>>(new Set());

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
          : "Payment required",
    );
  }

  async function loadNode(nodeId?: string) {
    setError(null);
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
      setError(data.error ?? "playback_failed");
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
            setStatus("HLS unavailable (CDN scaffold) — choices still work");
          }
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = sourceUrl;
      } else {
        setStatus("HLS not supported in this browser");
      }
    }

    void attach();
    return () => {
      cancelled = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [node]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !node) return;

    const onTime = () => {
      const t = video.currentTime;
      for (const cue of node.spliceCues) {
        if (firedCues.current.has(cue.id)) continue;
        if (t >= cue.atSeconds) {
          firedCues.current.add(cue.id);
          void playSplice(cue.prefixUrl, node.nameStemUrl, cue.suffixUrl);
        }
      }
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [node]);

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
      setError(data.error ?? "choice_failed");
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

  /** Clear current gate then reload — next 403/402 opens in-place. */
  async function clearGateAndRetry(body: Record<string, unknown>) {
    const pending = paywall.pendingNodeId;
    await patchSession(body);
    if (pending) {
      await loadNode(pending);
    }
  }

  return (
    <section className="flex flex-1 flex-col gap-3">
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

      <div className="ah-video-frame">
        <video
          ref={videoRef}
          className="bg-black"
          controls
          playsInline
          poster=""
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/70 to-transparent" />
      </div>

      {error ? <p className="text-sm text-rose-300">{error}</p> : null}

      {node?.choices?.length ? (
        <div className="flex flex-col gap-2">
          {node.choices.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => void choose(c.id)}
              className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-left text-sm font-medium text-[#f4f0ea] backdrop-blur-md transition hover:border-[rgba(212,160,90,0.45)] hover:bg-white/10"
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : node ? (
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
        onAgeClickwrap={() => {
          void clearGateAndRetry({ ageClickwrap: true });
        }}
        onUnlockStub={() => {
          void clearGateAndRetry({
            ageClickwrap: true,
            hasEntitlement: true,
            ageVerified: true,
          });
        }}
        onAgeVerifiedStub={() => {
          void clearGateAndRetry({ ageVerified: true });
        }}
      />
    </section>
  );
}
