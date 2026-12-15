"use client";

import type { Ref } from "react";

type Pt = readonly [number, number];

/** Closed Catmull-Rom spline through `pts`, emitted as cubic Béziers. */
function smooth(pts: readonly Pt[], tension = 1 / 6): string {
  const n = pts.length;
  const f = (v: number) => v.toFixed(1);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    d += `C${f(p1[0] + (p2[0] - p0[0]) * tension)} ${f(p1[1] + (p2[1] - p0[1]) * tension)} ${f(
      p2[0] - (p3[0] - p1[0]) * tension,
    )} ${f(p2[1] - (p3[1] - p1[1]) * tension)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}

/** Pose scale about the planted foot so the figure keeps the old stage height. */
const SCALE = 1.1;
const PIVOT: Pt = [250, 930];
const SHIFT_X = -38;

/** Upper body leans back from the waist; weight fades to zero by the hips. */
const LEAN = (10 * Math.PI) / 180;
const WAIST: Pt = [237, 560];
const bend = ([x, y]: Pt): Pt => {
  const t = Math.min(1, Math.max(0, (WAIST[1] - y) / 160));
  const a = LEAN * t * t * (3 - 2 * t);
  const dx = x - WAIST[0];
  const dy = y - WAIST[1];
  return [WAIST[0] + dx * Math.cos(a) - dy * Math.sin(a), WAIST[1] + dx * Math.sin(a) + dy * Math.cos(a)];
};
const fit = (pts: readonly Pt[]): Pt[] =>
  pts.map((p) => {
    const [x, y] = bend(p);
    return [PIVOT[0] + (x - PIVOT[0]) * SCALE + SHIFT_X, PIVOT[1] - (PIVOT[1] - y) * SCALE];
  });
const shape = (pts: readonly Pt[], tension?: number) => smooth(fit(pts), tension);

/** Aura ring geometry (SVG user units), centred on the figure's chest. */
const CHEST = fit([[224, 430]])[0];
export const AURA = { cx: CHEST[0], cy: CHEST[1], inner: 72, max: 44 } as const;

/** Profile head (faces up-left, tilted back ~52deg). Local coords, face toward -x. */
const HEAD_LOCAL: Pt[] = [
  [0, -36], [-10, -34], [-15, -26], [-17, -14], [-17, -6], [-24, 5], [-20, 9], [-17, 14],
  [-19, 20], [-16, 27], [-19, 32], [-14, 39], [-5, 42], [7, 41], [20, 36], [28, 22],
  [32, 6], [30, -14], [19, -30],
];
const HEAD_CENTER: Pt = [300, 282];
const HEAD_ROT = (56 * Math.PI) / 180;
const HEAD_SCALE = 1.2;
const HEAD_PTS: Pt[] = HEAD_LOCAL.map(([x, y]) => {
  const sx = x * HEAD_SCALE;
  const sy = y * HEAD_SCALE;
  return [
    HEAD_CENTER[0] + sx * Math.cos(HEAD_ROT) - sy * Math.sin(HEAD_ROT),
    HEAD_CENTER[1] + sx * Math.sin(HEAD_ROT) + sy * Math.cos(HEAD_ROT),
  ];
});

const HEAD = shape(HEAD_PTS);

/** Hair falling away from the tilted head, rim-lit by the doorway. */
const HAIR = shape([
  [326, 248], [345, 254], [359, 284], [361, 330], [351, 372], [347, 410], [341, 432],
  [334, 404], [331, 360], [329, 330], [319, 312],
]);

type Joint = readonly [x: number, y: number, halfWidth: number];

/** Tapered limb outline around a centre line; normals are averaged at each joint. */
function limb(joints: readonly Joint[]): string {
  const left: Pt[] = [];
  const right: Pt[] = [];
  joints.forEach(([x, y, w], i) => {
    const a = joints[Math.max(0, i - 1)];
    const b = joints[Math.min(joints.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    left.push([x + nx * w, y + ny * w]);
    right.push([x - nx * w, y - ny * w]);
  });
  return shape([...left, ...right.reverse()]);
}

const NECK = limb([[266, 388, 23], [262, 352, 15], [264, 322, 14]]);

/** Arched torso with a short slip skirt; one smooth outline, no interior detail. */
const TORSO = shape([
  [250, 376], [234, 388], [218, 410], [209, 436], [213, 462], [222, 490], [226, 520],
  [216, 555], [206, 590], [198, 640], [193, 702], [212, 714], [236, 707], [254, 718],
  [276, 709], [298, 718], [291, 684], [281, 648], [276, 615], [270, 580], [258, 545],
  [254, 508], [260, 476], [270, 448], [280, 420], [286, 398], [274, 384], [262, 378],
]);

/** Planted leg, slightly bent, ending in a flat bare-foot line at the floor. */
const STANCE_LEG = limb([[236, 690, 30], [234, 770, 17], [236, 830, 19], [239, 893, 9]]);
const STANCE_FOOT = shape([
  [231, 884], [247, 886], [256, 902], [260, 924], [252, 931], [220, 931], [196, 928],
  [186, 924], [200, 914], [222, 900],
]);

/** Raised leg: thigh kicked back from the hem, knee bent, shin up, toe pointed. */
const RAISED_LEG = limb([
  [250, 692, 26], [274, 730, 21], [298, 767, 15], [322, 736, 16], [342, 696, 11], [356, 664, 7.5],
]);
const RAISED_FOOT = limb([[356, 664, 7], [367, 645, 6.5], [379, 622, 2.5]]);

/** Back arm reaching down to the raised ankle to close the bow of the pose. */
const ARM = limb([[284, 398, 13], [320, 448, 11], [350, 505, 8.5], [354, 570, 7.5], [356, 650, 5]]);
const HAND = shape([[349, 652], [362, 650], [367, 664], [358, 674], [347, 668]]);

const BODY_SHAPES = [HEAD, HAIR, NECK, TORSO, STANCE_LEG, STANCE_FOOT, RAISED_LEG, RAISED_FOOT, ARM, HAND];

/** Earlobe catch-light on the rotated head. */
const GLINT = (() => {
  const [x, y] = fit([HEAD_PTS[HEAD_PTS.length - 4]])[0];
  return { cx: x, cy: y };
})();

type SilhouetteSceneProps = {
  auraPathRef?: Ref<SVGPathElement>;
  auraGlowRef?: Ref<SVGCircleElement>;
  preserve?: "meet" | "slice";
  className?: string;
};

/**
 * Art-directed backlit silhouette: an adult woman, head tilted back, back
 * arched, one leg raised, seen as a pure dark shape through a ribbed frosted
 * glass pane lit from the Room 412 doorway. Outline only: no interior anatomy.
 * Everything animated here is transform/opacity only so it stays on the
 * compositor at 60fps.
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
      aria-label="Backlit silhouette of Elena behind frosted glass beside the glowing doorway of Room 412"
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
        <linearGradient id="hs-rim" gradientUnits="userSpaceOnUse" x1="210" y1="0" x2="340" y2="0">
          <stop offset="0" stopColor="#e8b87d" stopOpacity="0" />
          <stop offset="0.3" stopColor="#e8b87d" stopOpacity="0.22" />
          <stop offset="0.6" stopColor="#ffd9a4" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ff9fb2" stopOpacity="1" />
        </linearGradient>
        <linearGradient id="hs-sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffe1b4" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffe9c9" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffe1b4" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="hs-pane-glow" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#ffe1b4" stopOpacity="0.6" />
          <stop offset="0.3" stopColor="#f0a77a" stopOpacity="0.26" />
          <stop offset="0.7" stopColor="#d9385a" stopOpacity="0.1" />
          <stop offset="1" stopColor="#d9385a" stopOpacity="0.04" />
        </linearGradient>
        <linearGradient id="hs-pane-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.12" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.86" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="hs-pane-mask" maskUnits="userSpaceOnUse" x="100" y="120" width="300" height="840">
          <rect x="112" y="128" width="276" height="822" fill="url(#hs-pane-fade)" />
        </mask>
        <linearGradient id="hs-flute" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.07" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.12" />
        </linearGradient>
        <pattern id="hs-flutes" width="12" height="40" patternUnits="userSpaceOnUse">
          <rect width="12" height="40" fill="url(#hs-flute)" />
        </pattern>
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
        <filter id="hs-blur-frost" x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="0.9" />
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

      {/* Frosted glass pane: doorway light diffused behind the figure */}
      <g data-layer="glass" mask="url(#hs-pane-mask)">
        <rect x="112" y="128" width="276" height="822" rx="22" fill="#12060d" opacity="0.88" />
        <rect x="112" y="128" width="276" height="822" rx="22" fill="url(#hs-pane-glow)" style={{ mixBlendMode: "screen" }} />
        <rect x="112" y="128" width="276" height="822" rx="22" fill="none" stroke="rgba(255,226,184,0.3)" strokeWidth="1.4" />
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
          <use href="#hs-figure" fill="#12060c" opacity="0.55" filter="url(#hs-blur-sm)" />
          <g filter="url(#hs-blur-frost)">
            <use href="#hs-figure" fill="none" stroke="url(#hs-rim)" strokeWidth="3" />
            <use href="#hs-figure" fill="url(#hs-body)" />
          </g>
          {/* Warm rim-light sweep across the form */}
          <g clipPath="url(#hs-figure-clip)" style={{ mixBlendMode: "screen" }}>
            <rect
              className="stage-sweep"
              x="190"
              y="230"
              width="110"
              height="710"
              fill="url(#hs-sweep)"
              transform="skewX(-14)"
            />
          </g>
          <circle cx={GLINT.cx} cy={GLINT.cy} r="1.9" fill="#ffe9c9" />
          <circle cx={GLINT.cx} cy={GLINT.cy} r="7" fill="url(#hs-bloom)" style={{ mixBlendMode: "screen" }} />
        </g>
      </g>

      {/* Ribbed glass in front of the figure: vertical flutes diffuse the shape */}
      <g data-layer="flutes" mask="url(#hs-pane-mask)" pointerEvents="none">
        <rect x="112" y="128" width="276" height="822" rx="22" fill="url(#hs-flutes)" />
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
