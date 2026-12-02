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
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
            Episode Player
          </p>
          <h2 className="text-2xl font-semibold text-zinc-50">{episodeTitle}</h2>
          <p className="text-sm text-zinc-400">
            Hi {displayName} — {status}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onOpenRoleplay}
            className="rounded-md border border-zinc-600 px-3 py-1.5 text-sm text-zinc-200 hover:border-zinc-400"
          >
            Roleplay
          </button>
          <button
            type="button"
            onClick={onOpenFantasy}
            className="rounded-md border border-zinc-600 px-3 py-1.5 text-sm text-zinc-200 hover:border-zinc-400"
          >
            Fantasy
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
        <video
          ref={videoRef}
          className="aspect-video w-full bg-black"
          controls
          playsInline
          poster=""
        />
      </div>

      {error ? <p className="text-sm text-rose-400">{error}</p> : null}

      {node?.choices?.length ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          {node.choices.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => void choose(c.id)}
              className="flex-1 rounded-md bg-zinc-100 px-4 py-3 text-sm font-medium text-zinc-900 hover:bg-white"
            >
              {c.label}
            </button>
          ))}
        </div>
      ) : node ? (
        <p className="text-sm text-zinc-500">
          End of seeded Episode 1 graph for this branch.
        </p>
      ) : null}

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
