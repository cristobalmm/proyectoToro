import { clamp01 } from "@/lib/progress-geometry";
import { ProgressFrame, type ProgressSlide } from "./ProgressFrame";

const X0 = 24;
const FULL = 282;

/** Peso corporal: la colchoneta se desenrolla; entera = 100%. Lo que falta queda enrollado en el extremo. */
export function MatProgress({ slide }: { slide: ProgressSlide }) {
  const pct = clamp01(slide.ratio);
  const width = pct * FULL;
  const roll = 9 + (1 - pct) * 15; // el rollo se achica a medida que se desenrolla
  return (
    <ProgressFrame
      slide={slide}
      tone={{
        surface: "surface-mat",
        border: "border-[#eee8f8] shadow-[0_0_0_1.5px_#d4c8ea]",
        text: "text-white",
        sub: "text-[#f6f2fd]",
        wordmark: { color: "text-white", lens: "#cdb8f0", hole: "#6b4fa0" },
      }}
    >
      <svg className="h-full w-full" viewBox="0 0 330 120">
        {/* Largo total de la colchoneta (lo que falta por desenrollar) */}
        <rect
          x={X0}
          y="38"
          width={FULL}
          height="48"
          rx="6"
          fill="none"
          stroke="#fff"
          strokeOpacity={0.3}
          strokeWidth={1.5}
          strokeDasharray="4 4"
        />
        {/* Parte desenrollada, con franjas */}
        <g>
          <rect x={X0} y="38" width={width} height="48" rx="6" fill="#cdb8f0" />
          {Array.from({ length: Math.floor(width / 24) }, (_, i) => (
            <rect
              key={i}
              x={X0 + 12 + i * 24}
              y="38"
              width="2"
              height="48"
              fill="#6b4fa0"
              opacity={0.18}
            />
          ))}
        </g>
        {/* Rollo en el extremo */}
        {pct < 1 && (
          <circle
            cx={X0 + width}
            cy={62 + 24 - roll}
            r={roll}
            fill="#b9a3e3"
            stroke="#4d3780"
            strokeWidth={2}
          />
        )}
      </svg>
    </ProgressFrame>
  );
}
