import { ringSegments } from "@/lib/ring-geometry";

const R = 34;
const CY = 74;

/**
 * El aro de la nariz del toro (UX-4, ADR 0031): un tramo por día de tu meta de la semana. Al cumplirla se cierra y se
 * vuelve dorado. `pop` lo hace saltar una vez. Decorativo: quien lo usa pone los días en texto.
 */
export function WeekRing({ days, target, pop = false, className }: { days: number; target: number; pop?: boolean; className?: string }) {
  const segments = ringSegments(days, target);
  if (segments.length === 0) return null;
  const closed = days >= target;
  return (
    <svg viewBox="0 0 100 116" className={className} aria-hidden="true">
      <g className={pop ? "bull-pop" : undefined}>
        {/* Cerrado, el aro también pasa por detrás del hocico y de las uniones. */}
        <circle cx={50} cy={CY} r={R} fill="none" stroke="#c98f12" strokeWidth={12} className={closed ? "transition-opacity delay-700 duration-300" : undefined} opacity={closed ? 1 : 0} />
        {segments.map((s) => (
          <g key={s.start} transform={`rotate(${s.start - 90} 50 ${CY})`} fill="none" strokeWidth={11}>
            <circle cx={50} cy={CY} r={R} pathLength={360} stroke="var(--line)" strokeDasharray={`${s.sweep} 720`} opacity={closed ? 0 : 1} />
            <circle
              cx={50}
              cy={CY}
              r={R}
              pathLength={360}
              stroke={closed ? "#f4b942" : "var(--done)"}
              strokeDasharray={`${s.sweep} 720`}
              strokeDashoffset={s.filled ? 0 : s.sweep}
              // Un tramo de largo 0 igual deja un punto en Safari: vacío no se dibuja.
              opacity={s.filled ? 1 : 0}
              className="transition-[stroke-dashoffset,stroke] duration-700 ease-out"
            />
          </g>
        ))}
      </g>
      {/* La cabeza del logo (BullLogo), con el aro pasando por la nariz */}
      <g transform="translate(25 -4) scale(0.5)">
        <path
          d="M5 13 L24 39 L40 44 L60 44 L76 39 L95 13 L86 46 L66 54 L63 73 L50 89 L37 73 L34 54 L14 46 Z"
          fill="var(--ink)"
          stroke="var(--ring-bg, var(--page))"
          strokeWidth={5}
          strokeLinejoin="round"
          paintOrder="stroke"
        />
        <path d="M38 57 L47 60 L40 62 Z M62 57 L53 60 L60 62 Z M41 74 L46 74 L44 79 Z M54 74 L59 74 L56 79 Z" fill="white" />
      </g>
      <text x={50} y={87} textAnchor="middle" fontSize={33} className="fill-ink font-display font-extrabold">
        {days}
        <tspan fontSize={20} className="fill-muted">{`/${target}`}</tspan>
      </text>
    </svg>
  );
}
