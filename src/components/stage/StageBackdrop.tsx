"use client";

import { useEffect, useRef, useState } from "react";
import { EmberCanvas } from "./EmberCanvas";
import { AURA, SilhouetteScene } from "./SilhouetteScene";
import { VOICE_BIN_COUNT, voiceBus } from "@/lib/voiceBus";

const RING_STEPS = 64;

/**
 * Fixed, full-bleed "Velvet Noir" stage: ambient plum room, backlit silhouette
 * by the Room 412 doorway, drifting embers, film grain, mouse/gyro parallax and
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
          className="absolute -inset-[3%] will-change-transform bottom-[7%] lg:left-[14%]"
        >
          <SilhouetteScene
            className="h-full w-full"
            preserve={slice ? "slice" : "meet"}
            auraPathRef={auraPath}
            auraGlowRef={auraGlow}
          />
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
