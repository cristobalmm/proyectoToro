import { clamp01 } from "@/lib/progress-geometry";
import { DRAW, ProgressFrame, type ProgressSlide } from "./ProgressFrame";

/** Óvalo de una pista (rectas + curvas), partiendo en la meta (arriba a la izquierda) en sentido horario. */
const lane = (r: number) =>
  `M110 ${95 - r} H220 A${r} ${r} 0 0 1 220 ${95 + r} H110 A${r} ${r} 0 0 1 110 ${95 - r} Z`;

/** Trote: se recorre una vuelta a la pista; vuelta completa = 100%. */
export function TrackProgress({ slide }: { slide: ProgressSlide }) {
  const pct = clamp01(slide.ratio);
  return (
    <ProgressFrame
      slide={slide}
      tone={{
        surface: "surface-tartan",
        border: "border-[#e6e9f8] shadow-[0_0_0_1.5px_#c5cbe8]",
        text: "text-white",
        sub: "text-[#eef0fb]",
        wordmark: { color: "text-white", lens: "#ffb547", hole: "#3a4a9c" },
      }}
    >
      <svg className="h-full w-full" viewBox="0 0 330 190">
        {/* Cancha interior y carriles */}
        <path d={lane(52)} fill="#2f7d3a" opacity={0.55} />
        {[56, 68, 80].map((r) => (
          <path
            key={r}
            d={lane(r)}
            fill="none"
            stroke="#fff"
            strokeOpacity={0.55}
            strokeWidth={1.5}
          />
        ))}
        {/* Lo recorrido, por el centro del carril 1 (al 0% no se dibuja: el remate redondo dejaría un punto) */}
        {pct > 0 && (
          <path
            d={lane(62)}
            pathLength={100}
            fill="none"
            stroke="#ffb547"
            strokeWidth={7}
            strokeLinecap="round"
            strokeDasharray="100 100"
            strokeDashoffset={100 - pct * 100}
            className={DRAW}
          />
        )}
        {/* Meta */}
        <path d="M110 15 V39" stroke="#fff" strokeWidth={3} />
      </svg>
    </ProgressFrame>
  );
}
