"use client";

import { useEffect, useRef, useState } from "react";
import { EmberCanvas } from "./EmberCanvas";
import Image from "next/image";
import { AURA, STAGE_IMAGE_SIZE, VoiceAura } from "./VoiceAura";
import { VOICE_BIN_COUNT, voiceBus } from "@/lib/voiceBus";

const RING_STEPS = 64;

/** Feathers the portrait's edges into the page so it never shows a hard rectangle. */
const EDGE_FADE = [
  "linear-gradient(to right, transparent 0%, #000 6%, #000 94%, transparent 100%)",
  "linear-gradient(to bottom, transparent 0%, #000 8%, #000 80%, transparent 100%)",
].join(", ");
const EDGE_FADE_STYLE = {
  WebkitMaskImage: EDGE_FADE,
  maskImage: EDGE_FADE,
  WebkitMaskComposite: "source-in",
  maskComposite: "intersect",
} as const;

/**
 * Fixed, full-bleed "Velvet Noir" stage: ambient plum room, backlit silhouette
 * photo standing in the glowing Room 412 doorway, drifting embers, film grain, mouse/gyro parallax and
 * the reactive voice aura. Everything pauses when the tab is hidden and goes
 * static under prefers-reduced-motion.
 */
export function StageBackdrop() {
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const emberRef = useRef<HTMLDivElement | null>(null);
  const auraPath = useRef<SVGPathElement | null>(null);
  const auraGlow = useRef<SVGCircleElement | null>(null);
  const [slice, setSlice] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-aspect-ratio: 3/5)");
    const apply = () => setSlice(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;

    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    let raf = 0;
    let running = false;
    let auraWasVisible = false;

    const onPointer = (e: PointerEvent) => {
      target.x = (e.clientX / window.innerWidth - 0.5) * 2;
      target.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      target.x = Math.max(-1, Math.min(1, e.gamma / 28));
      target.y = Math.max(-1, Math.min(1, (e.beta - 55) / 28));
    };

    function frame(now: number) {
      if (!running) return;
      cur.x += (target.x - cur.x) * 0.06;
      cur.y += (target.y - cur.y) * 0.06;
      if (sceneRef.current) {
        sceneRef.current.style.transform = `translate3d(${(cur.x * -14).toFixed(2)}px, ${(cur.y * -8).toFixed(2)}px, 0)`;
      }
      if (emberRef.current) {
        emberRef.current.style.transform = `translate3d(${(cur.x * 22).toFixed(2)}px, ${(cur.y * 12).toFixed(2)}px, 0)`;
      }

      const v = voiceBus.sample(now);
      const path = auraPath.current;
      const glow = auraGlow.current;
      if (path && glow) {
        const visible = v.level > 0.015;
        if (visible) {
          let d = "";
          for (let i = 0; i < RING_STEPS; i += 1) {
            const ang = (i / RING_STEPS) * Math.PI * 2 - Math.PI / 2;
            const bin = v.bins[Math.floor((i / RING_STEPS) * VOICE_BIN_COUNT) % VOICE_BIN_COUNT] ?? 0;
            const len = 2 + bin * AURA.max * (0.6 + v.level);
            const cos = Math.cos(ang);
            const sin = Math.sin(ang);
            d += `M${(AURA.cx + cos * AURA.inner).toFixed(1)} ${(AURA.cy + sin * AURA.inner).toFixed(1)}L${(AURA.cx + cos * (AURA.inner + len)).toFixed(1)} ${(AURA.cy + sin * (AURA.inner + len)).toFixed(1)}`;
          }
          path.setAttribute("d", d);
          path.style.opacity = String(Math.min(1, 0.35 + v.level * 0.9));
          glow.style.opacity = String(Math.min(1, v.level * 1.15));
          glow.style.transformBox = "fill-box";
          glow.style.transformOrigin = "center";
          glow.style.transform = `scale(${(0.82 + v.level * 0.5).toFixed(3)})`;
          auraWasVisible = true;
        } else if (auraWasVisible) {
          path.style.opacity = "0";
          glow.style.opacity = "0";
          auraWasVisible = false;
        }
      }
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (running) return;
      running = true;
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }
    const onVisibility = () => (document.hidden ? stop() : start());

    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("deviceorientation", onTilt, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    start();
    return () => {
      stop();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("deviceorientation", onTilt);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <>
      <div
        aria-hidden
        data-testid="stage-backdrop"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 78% 55%, rgba(217,56,90,0.2), transparent 62%), radial-gradient(ellipse 60% 50% at 18% 12%, rgba(232,184,125,0.1), transparent 60%), radial-gradient(ellipse 120% 90% at 50% 120%, #1c0a16, transparent 60%), linear-gradient(180deg, #0a050c 0%, #120812 55%, #060408 100%)",
        }}
      >
        <div
          ref={sceneRef}
          data-testid="stage-silhouette"
          className="absolute -top-[13.5vh] left-[calc(50%-32.34vh)] h-[115vh] w-[64.69vh] will-change-transform lg:left-[calc(64%-32.34vh)]"
          style={EDGE_FADE_STYLE}
        >
          <div data-layer="figure" className="stage-breathe absolute inset-0">
            <Image
              src="/images/room-412-silhouette-doorway-v2.jpg"
              alt="Backlit silhouette of Elena standing in the glowing doorway of Room 412 with her arms raised"
              width={STAGE_IMAGE_SIZE.width}
              height={STAGE_IMAGE_SIZE.height}
              priority
              sizes="576px"
              className="h-full w-full object-cover"
              style={{ objectPosition: "50% 50%" }}
            />
            <div
              aria-hidden
              className="stage-flicker absolute inset-0"
              style={{
                mixBlendMode: "screen",
                background:
                  "radial-gradient(ellipse 34% 30% at 50% 48%, rgba(255,190,120,0.2), transparent 70%)",
              }}
            />
            <div aria-hidden className="absolute left-[27.8%] top-[16.6%] h-[66.4%] w-[44.3%] overflow-hidden">
              <div
                className="stage-sweep absolute inset-y-0 left-[20%] w-[60%] opacity-0"
                style={{
                  mixBlendMode: "screen",
                  background:
                    "linear-gradient(90deg, transparent, rgba(255,226,184,0.26) 50%, transparent)",
                }}
              />
            </div>
            <VoiceAura auraPathRef={auraPath} auraGlowRef={auraGlow} />
          </div>
        </div>
        <div ref={emberRef} className="absolute inset-0 will-change-transform">
          <EmberCanvas slice={slice} />
        </div>
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 90% 80% at 50% 45%, transparent 40%, rgba(3,1,5,0.78) 100%)",
          }}
        />
        <div
          className="absolute inset-0 lg:hidden"
          style={{
            background:
              "radial-gradient(ellipse 85% 14% at 50% 33%, rgba(8,3,9,0.7), rgba(8,3,9,0.35) 60%, transparent 100%)",
          }}
        />
      </div>
      <div aria-hidden className="stage-grain" />
    </>
  );
}
