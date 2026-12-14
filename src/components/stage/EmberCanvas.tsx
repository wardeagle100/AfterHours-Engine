"use client";

import { useEffect, useRef } from "react";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  life: number;
  maxLife: number;
  phase: number;
  bokeh: boolean;
  rose: boolean;
};

function makeSprite(inner: string, mid: string): HTMLCanvasElement {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.35, mid);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return c;
}

/**
 * Lightweight GPU-composited ember + bokeh field: one canvas, pre-rendered
 * sprites, additive blending, DPR capped at 2. Pauses when the tab is hidden
 * and renders a single static frame under prefers-reduced-motion.
 */
export function EmberCanvas({ slice }: { slice: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const sliceRef = useRef(slice);

  useEffect(() => {
    sliceRef.current = slice;
  }, [slice]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const g = canvas.getContext("2d", { alpha: true });
    if (!g) return;

    const gold = makeSprite("rgba(255,236,200,1)", "rgba(232,184,125,0.55)");
    const rose = makeSprite("rgba(255,170,190,0.9)", "rgba(217,56,90,0.4)");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let particles: Particle[] = [];
    let raf = 0;
    let last = 0;
    let running = false;

    function doorX(): number {
      const scale = sliceRef.current
        ? Math.max(w / 600, h / 1000)
        : Math.min(w / 600, h / 1000);
      return w / 2 + (460 - 340) * scale;
    }

    function spawn(p: Particle | null, initial: boolean): Particle {
      const bokeh = p ? p.bokeh : Math.random() < 0.14;
      const maxLife = bokeh ? 14 + Math.random() * 10 : 5 + Math.random() * 6;
      const dx = doorX();
      const out: Particle = p ?? ({} as Particle);
      out.bokeh = bokeh;
      out.rose = Math.random() < (bokeh ? 0.6 : 0.3);
      out.maxLife = maxLife;
      out.life = initial ? Math.random() * maxLife : 0;
      out.phase = Math.random() * Math.PI * 2;
      if (bokeh) {
        out.r = 26 + Math.random() * 90;
        out.a = 0.05 + Math.random() * 0.08;
        out.x = Math.random() * w;
        out.y = Math.random() * h;
        out.vx = (Math.random() - 0.6) * 9;
        out.vy = -2 - Math.random() * 6;
      } else {
        out.r = 2 + Math.random() * 5;
        out.a = 0.35 + Math.random() * 0.55;
        out.x = dx + (Math.random() - 0.5) * 80 * (h / 900);
        out.y = h * (0.28 + Math.random() * 0.7);
        out.vx = -(8 + Math.random() * 34);
        out.vy = -(10 + Math.random() * 38);
      }
      return out;
    }

    function resize() {
      if (!canvas || !g) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const small = w < 700;
      const embers = small ? 34 : 64;
      const bokeh = small ? 5 : 11;
      particles = [];
      for (let i = 0; i < embers + bokeh; i += 1) {
        const p = { bokeh: i >= embers } as Particle;
        particles.push(spawn(p, true));
      }
    }

    function draw(t: number, dt: number) {
      if (!g) return;
      g.clearRect(0, 0, w, h);
      g.globalCompositeOperation = "lighter";
      for (const p of particles) {
        if (dt > 0) {
          p.life += dt;
          if (p.life >= p.maxLife || p.y < -p.r * 2 || p.x < -p.r * 2 || p.x > w + p.r * 2) {
            spawn(p, false);
          }
          const sway = p.bokeh ? 0 : Math.sin(t * 1.3 + p.phase) * 10;
          p.x += (p.vx + sway) * dt;
          p.y += p.vy * dt;
        }
        const k = p.life / p.maxLife;
        const fade = Math.min(1, k * 5) * Math.min(1, (1 - k) * 3.5);
        const tw = p.bokeh ? 1 : 0.65 + 0.35 * Math.sin(t * 4.2 + p.phase * 3);
        g.globalAlpha = Math.max(0, p.a * fade * tw);
        const size = p.r * 2;
        g.drawImage(p.rose ? rose : gold, p.x - p.r, p.y - p.r, size, size);
      }
      g.globalAlpha = 1;
    }

    function frame(now: number) {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      draw(now / 1000, dt);
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (running || reduce) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }
    const onVisibility = () => (document.hidden ? stop() : start());

    resize();
    draw(0, 0);
    start();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-testid="stage-embers"
      className="pointer-events-none absolute inset-0"
    />
  );
}
