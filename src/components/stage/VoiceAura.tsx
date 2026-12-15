"use client";

import type { Ref } from "react";

/** Aura geometry in the hero image's own pixel space (576x1024), centred on her torso. */
export const AURA = { cx: 306, cy: 468, inner: 58, max: 38 } as const;
export const STAGE_IMAGE_SIZE = { width: 576, height: 1024 } as const;

type VoiceAuraProps = {
  auraPathRef?: Ref<SVGPathElement>;
  auraGlowRef?: Ref<SVGCircleElement>;
};

/** Crimson-champagne glow plus waveform ring, driven per frame by the voice bus. */
export function VoiceAura({ auraPathRef, auraGlowRef }: VoiceAuraProps) {
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox={`0 0 ${STAGE_IMAGE_SIZE.width} ${STAGE_IMAGE_SIZE.height}`}
      preserveAspectRatio="xMidYMid slice"
      style={{ mixBlendMode: "screen" }}
      data-layer="aura"
    >
      <defs>
        <radialGradient id="hs-aura" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffe1b4" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#d9385a" stopOpacity="0.28" />
          <stop offset="1" stopColor="#d9385a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle ref={auraGlowRef} cx={AURA.cx} cy={AURA.cy} r="150" fill="url(#hs-aura)" opacity="0" />
      <path
        ref={auraPathRef}
        d=""
        fill="none"
        stroke="#ffd9a4"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0"
      />
    </svg>
  );
}
