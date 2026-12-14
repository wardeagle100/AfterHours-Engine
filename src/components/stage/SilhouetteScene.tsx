"use client";

import type { Ref } from "react";

/** Aura ring geometry (SVG user units), centred on the figure's chest. */
export const AURA = { cx: 258, cy: 352, inner: 86, max: 46 } as const;

const HEAD =
  "M 250 160 C 271 160 285 178 285 204 C 285 222 281 236 274 247 C 270 254 266 258 262 264 L 240 264 C 236 258 232 254 228 247 C 221 236 215 222 215 204 C 215 178 229 160 250 160 Z";

/** Long lock falling over the shadow-side shoulder. */
const HAIR =
  "M 234 163 C 214 170 203 194 205 224 C 207 254 203 282 190 310 C 185 321 193 331 204 324 C 224 313 234 290 233 262 C 227 246 223 226 225 204 C 226 188 231 174 240 166 Z";

/** Loose strand catching the doorway light. */
const HAIR_LIGHT =
  "M 279 178 C 290 196 291 226 283 248 C 293 238 300 214 295 194 C 292 184 286 178 279 178 Z";

const NECK = "M 238 252 L 263 252 L 268 274 L 232 274 Z";

const TORSO =
  "M 232 262 C 228 280 214 288 198 294 C 188 298 184 308 186 322 C 190 350 200 372 206 392 C 210 410 208 430 204 452 C 200 480 190 500 190 530 C 190 600 204 680 202 770 C 200 850 190 900 184 930 L 324 930 C 320 900 310 850 308 790 C 306 720 318 640 324 560 C 328 520 324 490 314 462 C 306 440 301 420 299 400 C 299 380 308 356 312 336 C 316 316 314 302 304 296 C 290 290 272 282 268 262 Z";

const ARM_LEFT =
  "M 188 312 C 177 340 171 380 169 420 C 167 456 171 490 177 522 L 193 524 C 193 490 191 456 193 420 C 195 392 201 366 207 342 Z";
const HAND_LEFT = "M 177 520 C 171 534 175 552 184 556 C 193 552 197 534 193 520 Z";

const ARM_RIGHT =
  "M 304 316 C 324 338 348 382 356 432 C 358 448 348 462 336 472 L 322 482 L 314 470 C 326 458 332 446 328 432 C 322 400 306 372 294 352 Z";
const HAND_RIGHT = "M 312 466 C 320 486 334 492 342 480 C 336 472 326 466 322 462 Z";

/** Gown slit: reveals the stance-leg edge so the lower body reads as a figure, not a column. */
const SLIT = "M 262 590 C 258 680 262 790 250 930";

const BODY_SHAPES = [HEAD, HAIR, HAIR_LIGHT, NECK, TORSO, ARM_LEFT, HAND_LEFT, ARM_RIGHT, HAND_RIGHT];

type SilhouetteSceneProps = {
  auraPathRef?: Ref<SVGPathElement>;
  auraGlowRef?: Ref<SVGCircleElement>;
  /** viewBox x origin; shifts the door/figure pair toward the visual centre. */
  preserve?: "meet" | "slice";
  className?: string;
};

/**
 * Art-directed backlit silhouette: a dark, R-rated full-length figure lit by a
 * warm amber-crimson crack from the Room 412 doorway. Everything animated here
 * is transform/opacity only so it stays on the compositor at 60fps.
 */
export function SilhouetteScene({
  auraPathRef,
  auraGlowRef,
  preserve = "meet",
  className,
}: SilhouetteSceneProps) {
  return (
    <svg
      className={className}
      viewBox="40 0 600 1000"
      preserveAspectRatio={`xMid${preserve === "slice" ? "YMax slice" : "YMax meet"}`}
      role="img"
      aria-label="Backlit silhouette of Elena beside the glowing doorway of Room 412"
      data-testid="stage-silhouette"
      width="100%"
      height="100%"
    >
      <defs>
        <linearGradient id="hs-door" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3dc" />
          <stop offset="0.38" stopColor="#f2c58a" />
          <stop offset="0.78" stopColor="#e2566f" />
          <stop offset="1" stopColor="#a92548" />
        </linearGradient>
        <linearGradient id="hs-shaft" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#ffe1b4" stopOpacity="0.62" />
          <stop offset="0.45" stopColor="#e8b87d" stopOpacity="0.2" />
          <stop offset="1" stopColor="#d9385a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="hs-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2c58a" stopOpacity="0.55" />
          <stop offset="1" stopColor="#d9385a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="hs-body" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#050208" />
          <stop offset="0.62" stopColor="#0a040c" />
          <stop offset="1" stopColor="#2b0e18" />
        </linearGradient>
        <linearGradient id="hs-rim" gradientUnits="userSpaceOnUse" x1="180" y1="0" x2="360" y2="0">
          <stop offset="0" stopColor="#e8b87d" stopOpacity="0" />
          <stop offset="0.45" stopColor="#e8b87d" stopOpacity="0.08" />
          <stop offset="0.8" stopColor="#ffd9a4" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ff9fb2" stopOpacity="1" />
        </linearGradient>
        <linearGradient id="hs-sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffe1b4" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffe9c9" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffe1b4" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="hs-bloom" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffe3bd" stopOpacity="0.85" />
          <stop offset="0.4" stopColor="#e8b87d" stopOpacity="0.35" />
          <stop offset="1" stopColor="#d9385a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hs-aura" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffe1b4" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#d9385a" stopOpacity="0.28" />
          <stop offset="1" stopColor="#d9385a" stopOpacity="0" />
        </radialGradient>
        <filter id="hs-blur-sm" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
        <filter id="hs-blur-lg" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="16" />
        </filter>
        <filter id="hs-blur-xl" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="34" />
        </filter>
        <clipPath id="hs-figure-clip">
          {BODY_SHAPES.map((d) => (
            <path key={d} d={d} />
          ))}
        </clipPath>
        <g id="hs-figure">
          {BODY_SHAPES.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </defs>

      {/* Doorway: frame, glowing opening, ajar leaf */}
      <g data-layer="door" className="stage-flicker">
        <ellipse
          cx="500"
          cy="520"
          rx="190"
          ry="470"
          fill="url(#hs-bloom)"
          filter="url(#hs-blur-xl)"
          style={{ mixBlendMode: "screen" }}
          opacity="0.75"
        />
        <rect x="390" y="132" width="148" height="808" rx="3" fill="#0a050b" stroke="rgba(232,184,125,0.35)" strokeWidth="1.4" />
        <rect x="404" y="148" width="120" height="784" fill="url(#hs-door)" />
        <polygon points="404,148 478,124 478,956 404,932" fill="#0d060e" />
        <polygon points="404,148 478,124 478,956 404,932" fill="none" stroke="rgba(232,184,125,0.28)" strokeWidth="1" />
        <polygon points="478,124 484,126 484,954 478,956" fill="#ffe9c9" opacity="0.9" />
        <g transform="translate(441 560)">
          <circle r="5.2" fill="#ffe9c9" />
          <path d="M -2.6 3 L 2.6 3 L 4.4 17 L -4.4 17 Z" fill="#ffe9c9" />
          <circle r="11" fill="url(#hs-bloom)" filter="url(#hs-blur-sm)" style={{ mixBlendMode: "screen" }} />
        </g>
      </g>

      {/* Volumetric shaft + floor spill */}
      <g style={{ mixBlendMode: "screen" }}>
        <g className="stage-shaft" style={{ transformOrigin: "490px 520px", transformBox: "view-box" }}>
          <polygon points="480,150 480,930 60,990 60,640" fill="url(#hs-shaft)" filter="url(#hs-blur-lg)" />
          <polygon points="484,330 484,760 150,900 150,560" fill="url(#hs-shaft)" opacity="0.55" filter="url(#hs-blur-sm)" />
        </g>
        <polygon points="478,936 530,936 640,1000 90,1000" fill="url(#hs-floor)" filter="url(#hs-blur-sm)" />
      </g>

      {/* Figure */}
      <g data-layer="figure">
        <g className="stage-breathe">
          {/* Rim light drawn under the fill so only the outer edge of each stroke shows. */}
          <use
            href="#hs-figure"
            fill="none"
            stroke="url(#hs-rim)"
            strokeWidth="9"
            filter="url(#hs-blur-sm)"
            style={{ mixBlendMode: "screen" }}
          />
          <use href="#hs-figure" fill="none" stroke="url(#hs-rim)" strokeWidth="3" />
          <use href="#hs-figure" fill="url(#hs-body)" />
          <path d={SLIT} fill="none" stroke="rgba(232,184,125,0.22)" strokeWidth="1.2" />
          {/* Warm rim-light sweep across the form */}
          <g clipPath="url(#hs-figure-clip)" style={{ mixBlendMode: "screen" }}>
            <rect
              className="stage-sweep"
              x="170"
              y="150"
              width="90"
              height="790"
              fill="url(#hs-sweep)"
              transform="skewX(-14)"
            />
          </g>
          <circle cx="283" cy="224" r="1.9" fill="#ffe9c9" />
          <circle cx="283" cy="224" r="7" fill="url(#hs-bloom)" style={{ mixBlendMode: "screen" }} />
        </g>
      </g>

      {/* Voice aura: crimson-champagne glow + waveform ring */}
      <g data-layer="aura" style={{ mixBlendMode: "screen" }}>
        <circle
          ref={auraGlowRef}
          cx={AURA.cx}
          cy={AURA.cy}
          r="150"
          fill="url(#hs-aura)"
          opacity="0"
        />
        <path
          ref={auraPathRef}
          d=""
          fill="none"
          stroke="#ffd9a4"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0"
        />
      </g>
    </svg>
  );
}
