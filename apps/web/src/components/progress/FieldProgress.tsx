import { segmentsProgress } from "@/lib/progress-geometry";
import { DRAW, ProgressFrame, type ProgressSlide } from "./ProgressFrame";

/** Líneas de una cancha de fútbol vista desde arriba, en el orden en que se pintan, con su largo real. */
const LINES = [
  { d: "M15 18 H315 V172 H15 Z", len: 908 }, // contorno
  { d: "M165 18 V172", len: 154 }, // mitad de cancha
  { d: "M165 71 A24 24 0 1 1 165 119 A24 24 0 1 1 165 71", len: 151 }, // círculo central
  { d: "M15 55 H70 V135 H15", len: 190 }, // áreas
  { d: "M315 55 H260 V135 H315", len: 190 },
  { d: "M15 78 H35 V112 H15", len: 74 }, // áreas chicas
  { d: "M315 78 H295 V112 H315", len: 74 },
];
const LENS = LINES.map((l) => l.len);

/** Fútbol: una cancha de pasto que se va trazando con tiza. Cancha completa = 100%. */
export function FieldProgress({ slide }: { slide: ProgressSlide }) {
  const drawn = segmentsProgress(LENS, slide.ratio);
  return (
    <ProgressFrame
      slide={slide}
      tone={{
        surface: "surface-grass",
        border: "border-[#e4f1e1] shadow-[0_0_0_1.5px_#c3dcbf]",
        text: "text-white",
        sub: "text-white",
        wordmark: {
          color: "text-white chalk",
          lens: "#f2f2f2",
          hole: "#2f7d3a",
        },
      }}
    >
      <svg className="h-full w-full" viewBox="0 0 330 190">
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
            {(drawn[i] ?? 0) > 0 && (
              <path
                d={l.d}
                pathLength={100}
                fill="none"
                stroke="#fff"
                strokeWidth={3}
                strokeLinecap="square"
                strokeDasharray="100 100"
                strokeDashoffset={100 - (drawn[i] ?? 0)}
                className={DRAW}
              />
            )}
          </g>
        ))}
        {/* Punto central: aparece cuando el círculo central está trazado */}
        <circle
          cx="165"
          cy="95"
          r="3"
          fill="#fff"
          opacity={(drawn[2] ?? 0) >= 100 ? 1 : 0.22}
        />
      </svg>
    </ProgressFrame>
  );
}
