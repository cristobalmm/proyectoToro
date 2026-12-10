import { clamp01, pointAlong, type Point } from "@/lib/progress-geometry";
import { DRAW, ProgressFrame, type ProgressSlide } from "./ProgressFrame";

/** Sendero en zigzag desde la base hasta la cumbre (viewBox 330×150). */
const TRAIL: Point[] = [
  [40, 146],
  [122, 128],
  [96, 108],
  [160, 94],
  [138, 72],
  [190, 56],
  [176, 38],
  [205, 20],
];
const TRAIL_D = `M${TRAIL.map((p) => p.join(" ")).join(" L")}`;

/** Trekking: el caminante sube el sendero; en la cumbre = 100%. */
export function MountainProgress({ slide }: { slide: ProgressSlide }) {
  const pct = clamp01(slide.ratio);
  const hiker = pointAlong(TRAIL, pct);
  return (
    <ProgressFrame
      slide={slide}
      tone={{
        surface: "surface-earth",
        border: "border-[#f2e6d6] shadow-[0_0_0_1.5px_#dcc6a8]",
        text: "text-[#2e2110]",
        sub: "text-[#2e2110]",
        wordmark: { color: "text-[#2e2110]", lens: "#5c6b3a", hole: "#c98d4b" },
      }}
    >
      <svg
        className="h-full w-full"
        viewBox="0 0 330 150"
        preserveAspectRatio="xMidYMax meet"
      >
        {/* Cordillera de fondo y el cerro */}
        <path
          d="M0 150 L60 96 L92 112 L150 60 L330 150 Z"
          fill="#7d6a49"
          opacity={0.35}
        />
        <path d="M20 150 L120 90 L150 104 L205 18 L320 150 Z" fill="#5c6b3a" />
        <path
          d="M205 18 L188 44 L198 40 L206 48 L214 39 L222 44 Z"
          fill="#f4efe6"
        />
        {/* Sendero: completo tenue y lo recorrido marcado */}
        <path
          d={TRAIL_D}
          fill="none"
          stroke="#f4efe6"
          strokeOpacity={0.35}
          strokeWidth={2.5}
          strokeDasharray="4 4"
        />
        <path
          d={TRAIL_D}
          pathLength={100}
          fill="none"
          stroke="#f4efe6"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="100 100"
          strokeDashoffset={100 - pct * 100}
          className={DRAW}
        />
        {/* Bandera en la cumbre */}
        <path d="M205 20 V4" stroke="#3a2a14" strokeWidth={2} />
        <path
          d="M205 4 L219 8 L205 12 Z"
          fill={pct >= 1 ? "#f4b942" : "#f4efe6"}
        />
        {/* Caminante */}
        {/* Se mueve al mismo ritmo que el trazo del sendero. */}
        <circle
          r={6}
          fill="#f4b942"
          stroke="#3a2a14"
          strokeWidth={2}
          style={{ transform: `translate(${hiker.x}px, ${hiker.y}px)` }}
          className="transition-transform duration-[1200ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
        />
      </svg>
    </ProgressFrame>
  );
}
