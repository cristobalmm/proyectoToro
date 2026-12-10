import { Wordmark } from "@/components/brand/Wordmark";

import type { MetricSlide } from "@/lib/plan/metric-slide-type";

type Props = {
  slide: Pick<
    MetricSlide,
    "ratio" | "value" | "label" | "mark" | "description"
  >;
};

/**
 * Líneas de una cancha de dobles vista desde arriba, en el orden en que se "pintan".
 * `len` es el largo real de cada trazo (en unidades del viewBox) para repartir el avance.
 */
const LINES = [
  { d: "M15 18 H315 V172 H15 Z", len: 908 }, // contorno
  { d: "M15 37 H315", len: 300 }, // lateral de singles
  { d: "M15 153 H315", len: 300 },
  { d: "M84 37 V153", len: 116 }, // líneas de servicio
  { d: "M246 37 V153", len: 116 },
  { d: "M84 95 H246", len: 162 }, // línea central de servicio
];
const TOTAL = LINES.reduce((sum, l) => sum + l.len, 0);

/** Cuánto de cada línea está dibujado (0–100) para un avance total `pct` (0–1). */
export function linesProgress(pct: number): number[] {
  let budget = Math.min(Math.max(pct, 0), 1) * TOTAL;
  return LINES.map((l) => {
    const drawn = Math.max(0, Math.min(l.len, budget));
    budget -= l.len;
    return (drawn / l.len) * 100;
  });
}

/**
 * Tenis: cada métrica es una cancha de arcilla que se va trazando con tiza. Cancha completa = 100%.
 */
export function CourtProgress({ slide }: Props) {
  const pct = Math.min(Math.max(slide.ratio, 0), 1);
  const drawn = linesProgress(pct);

  return (
    <div
      className="surface-clay relative h-[290px] overflow-hidden rounded-[28px] border-[6px] border-[#f3e3d8] shadow-[0_0_0_1.5px_#e2c9b9]"
      role="img"
      aria-label={slide.description}
    >
      {/* La marca escrita con tiza sobre la arcilla, como en la pared de la piscina */}
      <Wordmark
        decorative
        variant="chalk"
        className="absolute left-3.5 top-2.5"
      />
      {/* La cancha va bajo la marca y sobre el número: nada se tapa. */}
      <svg
        className="absolute left-0 top-[44px] h-[110px] w-full"
        viewBox="0 0 330 190"
        aria-hidden="true"
      >
        {LINES.map((l, i) => (
          <g key={i}>
            <path
              d={l.d}
              pathLength={100}
              fill="none"
              stroke="#fff"
              strokeOpacity={0.22}
              strokeWidth={3}
            />
            <path
              d={l.d}
              pathLength={100}
              fill="none"
              stroke="#fff"
              strokeWidth={3}
              strokeLinecap="square"
              strokeDasharray="100 100"
              strokeDashoffset={100 - (drawn[i] ?? 0)}
              className="transition-[stroke-dashoffset] duration-[1200ms] motion-reduce:transition-none ease-[cubic-bezier(.2,.8,.2,1)]"
            />
          </g>
        ))}
        <line
          x1="165"
          y1="18"
          x2="165"
          y2="172"
          stroke="#3b1d10"
          strokeWidth={2}
          strokeDasharray="3 3"
        />
        <circle cx="165" cy="18" r="3.5" fill="#3b1d10" />
        <circle cx="165" cy="172" r="3.5" fill="#3b1d10" />
      </svg>

      <div
        className="absolute bottom-[18px] left-5 text-white"
        aria-hidden="true"
      >
        <p
          className={`font-display font-extrabold leading-[0.85] ${slide.value.length > 4 ? "text-[64px]" : "text-[84px]"}`}
        >
          {slide.value}
        </p>
        <p className="mt-1.5 text-[15px] font-semibold text-[#fff4ec]">
          {slide.label}
        </p>
      </div>
      <p
        className="absolute bottom-[50px] right-4 max-w-[38%] text-right text-xs font-semibold text-[#fff4ec]"
        aria-hidden="true"
      >
        {slide.mark}
      </p>
    </div>
  );
}
