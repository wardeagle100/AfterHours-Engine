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
  return smooth([...left, ...right.reverse()]);
}

/** Aura ring geometry (SVG user units), centred on the leaning torso. */
export const AURA = { cx: 246, cy: 482, inner: 70, max: 44 } as const;

/**
 * Woman in profile leaning forward over a low block: one arm planted on it,
 * head dipped, hair hanging, back in a long curve, one knee raised out behind
 * her with the foot lifted, the other leg straight down. Each part carries its
 * own density so the far leg and arm read as lighter mid-tones.
 */
const HEAD = smooth([
  [140, 376], [160, 360], [185, 362], [203, 378], [205, 400], [192, 422], [170, 432], [150, 424], [138, 402],
]);
const HAIR_CURTAIN = smooth([
  [132, 392], [146, 366], [176, 358], [194, 384], [190, 440], [182, 506], [166, 524], [150, 506], [132, 524], [120, 500], [126, 440],
]);
const TORSO = smooth([
  [198, 396], [226, 386], [258, 396], [286, 428], [303, 478], [311, 530], [312, 566], [302, 598], [284, 602],
  [266, 586], [270, 560], [252, 508], [238, 462], [222, 430], [210, 412],
]);
const ARM = limb([[196, 424, 13], [184, 472, 10], [172, 532, 8.5], [158, 592, 7]]);
const HAND = smooth([[140, 608], [162, 598], [174, 610], [162, 621], [140, 619]]);
const THIGH = limb([[292, 566, 25], [332, 560, 19], [376, 566, 15], [417, 578, 12]]);
const KNEE = smooth([[404, 570], [420, 566], [432, 578], [426, 592], [410, 594], [402, 582]]);
const SHIN = limb([[418, 584, 12], [398, 620, 10.5], [364, 652, 9], [330, 680, 6.5], [306, 706, 4.5], [296, 724, 2.5]]);
const STANCE = limb([[290, 592, 26], [286, 660, 22], [276, 742, 16], [268, 822, 12], [264, 884, 8.5]]);
const STANCE_FOOT = smooth([[252, 934], [258, 908], [266, 886], [278, 888], [284, 912], [292, 932], [262, 938]]);
const BLOCK = smooth([[88, 626], [102, 612], [196, 610], [208, 622], [207, 930], [90, 933]], 0.1);

const BODY_PARTS: ReadonlyArray<readonly [d: string, density: number]> = [
  [HAIR_CURTAIN, 0.8],
  [HEAD, 0.95],
  [TORSO, 1],
  [ARM, 0.85],
  [HAND, 0.85],
  [THIGH, 0.92],
  [KNEE, 0.92],
  [SHIN, 0.78],
  [STANCE, 0.7],
  [STANCE_FOOT, 0.7],
];

const HAIR_STRANDS: ReadonlyArray<string> = [
  "M140 410 Q128 460 122 508",
  "M148 414 Q142 466 140 522",
  "M156 420 Q154 470 150 512",
  "M164 424 Q164 478 162 528",
  "M172 424 Q176 470 176 516",
  "M180 418 Q186 462 184 506",
  "M134 402 Q120 446 112 492",
  "M188 410 Q194 450 192 490",
];

type SilhouetteSceneProps = {
  auraPathRef?: Ref<SVGPathElement>;
  auraGlowRef?: Ref<SVGCircleElement>;
  preserve?: "meet" | "slice";
  className?: string;
};

/**
 * Art-directed backlit silhouette: an adult woman leaning forward over a low
 * block, seen as a soft, heavily diffused shadow through frosted glass lit by
 * the Room 412 doorway. Pure shadow shape: blurred edges, no interior anatomy.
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
      viewBox={preserve === "slice" ? "20 0 600 1000" : "40 0 600 1000"}
      preserveAspectRatio={`xMid${preserve === "slice" ? "YMax slice" : "YMax meet"}`}
      role="img"
      aria-label="Soft backlit silhouette of Elena leaning over a ledge behind frosted glass beside the glowing doorway of Room 412"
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
        <linearGradient id="hs-body" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1a0812" />
          <stop offset="0.6" stopColor="#0d050b" />
          <stop offset="1" stopColor="#1f0a14" />
        </linearGradient>
        <linearGradient id="hs-rim" gradientUnits="userSpaceOnUse" x1="90" y1="0" x2="440" y2="0">
          <stop offset="0" stopColor="#d9385a" stopOpacity="0.55" />
          <stop offset="0.55" stopColor="#f0a77a" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffd9a4" stopOpacity="1" />
        </linearGradient>
        <linearGradient id="hs-sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffe1b4" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffe9c9" stopOpacity="0.2" />
          <stop offset="1" stopColor="#ffe1b4" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="hs-pane-glow" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#ffe1b4" stopOpacity="0.62" />
          <stop offset="0.35" stopColor="#f0a77a" stopOpacity="0.34" />
          <stop offset="0.75" stopColor="#d9385a" stopOpacity="0.2" />
          <stop offset="1" stopColor="#d9385a" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id="hs-pane-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.4" />
          <stop offset="0.14" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.88" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="hs-pane-mask" maskUnits="userSpaceOnUse" x="60" y="120" width="390" height="840">
          <rect x="76" y="128" width="352" height="822" fill="url(#hs-pane-fade)" />
        </mask>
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
        <filter id="hs-blur-frost" x="-15%" y="-15%" width="130%" height="130%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <filter id="hs-blur-diffuse" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
        <filter id="hs-blur-hair" x="-30%" y="-10%" width="160%" height="120%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
        <filter id="hs-blur-lg" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="16" />
        </filter>
        <filter id="hs-blur-xl" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="34" />
        </filter>
        <clipPath id="hs-figure-clip">
          {BODY_PARTS.map(([d]) => (
            <path key={d} d={d} />
          ))}
        </clipPath>
        <g id="hs-figure">
          {BODY_PARTS.map(([d]) => (
            <path key={d} d={d} />
          ))}
        </g>
      </defs>

      {/* Doorway and light shaft, nudged right to leave room for the pose */}
      <g transform="translate(44 0)">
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

        <g style={{ mixBlendMode: "screen" }}>
          <g className="stage-shaft" style={{ transformOrigin: "490px 520px", transformBox: "view-box" }}>
            <polygon points="480,150 480,930 60,990 60,640" fill="url(#hs-shaft)" filter="url(#hs-blur-lg)" />
            <polygon points="484,330 484,760 150,900 150,560" fill="url(#hs-shaft)" opacity="0.55" filter="url(#hs-blur-sm)" />
          </g>
          <polygon points="478,936 530,936 640,1000 90,1000" fill="url(#hs-floor)" filter="url(#hs-blur-sm)" />
        </g>
      </g>

      {/* Frosted glass pane: doorway light diffused behind the figure */}
      <g data-layer="glass" mask="url(#hs-pane-mask)">
        <rect x="76" y="128" width="352" height="822" rx="24" fill="#12060d" opacity="0.88" />
        <rect x="76" y="128" width="352" height="822" rx="24" fill="url(#hs-pane-glow)" style={{ mixBlendMode: "screen" }} />
        <ellipse
          cx="270"
          cy="560"
          rx="170"
          ry="300"
          fill="url(#hs-bloom)"
          opacity="0.5"
          filter="url(#hs-blur-lg)"
          style={{ mixBlendMode: "screen" }}
        />
        <rect x="76" y="128" width="352" height="822" rx="24" fill="none" stroke="rgba(255,226,184,0.22)" strokeWidth="1.4" />
      </g>

      {/* Figure: soft shadow, no hard outline */}
      <g data-layer="figure">
        <g className="stage-breathe">
          {/* Warm backlight bleeding around the shadow */}
          <use
            href="#hs-figure"
            fill="none"
            stroke="url(#hs-rim)"
            strokeWidth="16"
            opacity="0.7"
            filter="url(#hs-blur-diffuse)"
            style={{ mixBlendMode: "screen" }}
          />
          {/* The ledge, lit from behind, reads as a lighter mid-tone */}
          <g filter="url(#hs-blur-frost)">
            <path d={BLOCK} fill="#3a1722" opacity="0.8" />
            <path d="M92 622 L204 618" stroke="#ffd9a4" strokeWidth="3" strokeLinecap="round" opacity="0.5" />
          </g>
          {/* Diffuse penumbra then the denser core */}
          <g filter="url(#hs-blur-diffuse)" opacity="0.6">
            {BODY_PARTS.map(([d, o]) => (
              <path key={d} d={d} fill="url(#hs-body)" opacity={o} />
            ))}
          </g>
          <g filter="url(#hs-blur-frost)">
            {BODY_PARTS.map(([d, o]) => (
              <path key={d} d={d} fill="url(#hs-body)" opacity={o} />
            ))}
          </g>
          <g filter="url(#hs-blur-hair)" fill="none" stroke="#12060c" strokeLinecap="round" opacity="0.75">
            {HAIR_STRANDS.map((d, i) => (
              <path key={d} d={d} strokeWidth={4.2 - (i % 3) * 0.9} />
            ))}
          </g>
          {/* Warm light sweep drifting across the shadow */}
          <g filter="url(#hs-blur-frost)">
            <g clipPath="url(#hs-figure-clip)" style={{ mixBlendMode: "screen" }}>
              <rect
                className="stage-sweep"
                x="150"
                y="340"
                width="130"
                height="610"
                fill="url(#hs-sweep)"
                transform="skewX(-14)"
              />
            </g>
          </g>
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
