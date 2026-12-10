import { platesLoaded } from "@/lib/progress-geometry";
import { ProgressFrame, type ProgressSlide } from "./ProgressFrame";

/** Discos por lado, de adentro hacia afuera (colores de discos olímpicos: 25, 20, 15, 10 y 5 kg). */
const PLATES = [
  { h: 104, color: "#c8312b" },
  { h: 96, color: "#2f5fb3" },
  { h: 86, color: "#f5c84c" },
  { h: 74, color: "#2e8b57" },
  { h: 58, color: "#e9ecef" },
];
const W = 13;
const GAP = 2;

/** Gimnasio: la barra se carga con un disco por lado cada 20%; barra cargada = 100%. Solo discos completos. */
export function BarbellProgress({ slide }: { slide: ProgressSlide }) {
  const loaded = platesLoaded(slide.ratio, PLATES.length);
  return (
    <ProgressFrame
      slide={slide}
      tone={{
        surface: "surface-steel",
        border: "border-[#e1e4e8] shadow-[0_0_0_1.5px_#c4c9cf]",
        text: "text-white",
        sub: "text-[#eef0f2]",
        wordmark: { color: "text-white", lens: "#f5c84c", hole: "#2b2f36" },
      }}
    >
      <svg className="h-full w-full" viewBox="0 0 330 120">
        {/* Barra, agarre central y topes */}
        <rect x="14" y="57" width="302" height="6" rx="3" fill="#c4c9cf" />
        <rect x="120" y="55" width="90" height="10" rx="2" fill="#9aa1aa" />
        <rect x="102" y="46" width="6" height="28" rx="2" fill="#c4c9cf" />
        <rect x="222" y="46" width="6" height="28" rx="2" fill="#c4c9cf" />
        {PLATES.map((p, i) => {
          const on = i < loaded;
          const y = 60 - p.h / 2;
          const xl = 102 - (i + 1) * (W + GAP);
          const xr = 228 + GAP + i * (W + GAP);
          const common = on
            ? { fill: p.color, stroke: "#1f2328", strokeWidth: 1.5 }
            : {
                fill: "none",
                stroke: "#fff",
                strokeOpacity: 0.3,
                strokeWidth: 1.5,
                strokeDasharray: "3 3",
              };
          return (
            <g key={i}>
              <rect x={xl} y={y} width={W} height={p.h} rx={3} {...common} />
              <rect x={xr} y={y} width={W} height={p.h} rx={3} {...common} />
            </g>
          );
        })}
      </svg>
    </ProgressFrame>
  );
}
