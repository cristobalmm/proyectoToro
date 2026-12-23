// El toro que se arma con tus logros (UX-3, ADR 0030): cada familia de hitos es una pieza y cada hito ganado, un nivel.
// Sale siempre de achievements() (ADR 0022): no se guarda nada. Puro.
import { ACHIEVEMENTS, type Achievements, type EarnedMilestone, type Milestone, type NextMilestone } from "./achievements";

/** Cuernos (racha), cabeza (horas), antiparras (km nadados), cintillo (km trotados) y cencerro (desnivel). */
export type BullPart = "horns" | "head" | "goggles" | "headband" | "bell";

export interface BullPartState {
  part: BullPart;
  /** Hitos ganados de su familia. */
  level: number;
  max: number;
  /** Del umbral menor al mayor. */
  earned: EarnedMilestone[];
  /** null: pieza completa, o un deporte que todavía no registras con distancia o desnivel. */
  next: NextMilestone | null;
}

const MAX_LEVEL: Record<BullPart, number> = {
  horns: ACHIEVEMENTS.STREAK_WEEKS.length,
  head: ACHIEVEMENTS.TOTAL_HOURS.length,
  goggles: ACHIEVEMENTS.SWIM_KM.length,
  headband: ACHIEVEMENTS.RUN_KM.length,
  bell: ACHIEVEMENTS.HIKE_ELEVATION_M.length,
};
const ORDER: readonly BullPart[] = ["horns", "head", "goggles", "headband", "bell"];

/** Pieza a la que pertenece un hito y su umbral, para ordenar los de una misma pieza. */
function placeOf(m: Milestone): { part: BullPart; threshold: number } {
  switch (m.kind) {
    case "streak":
      return { part: "horns", threshold: m.weeks };
    case "hours":
      return { part: "head", threshold: m.hours };
    case "distance":
      return { part: m.sportId === "swimming" ? "goggles" : "headband", threshold: m.km };
    case "elevation":
      return { part: "bell", threshold: m.meters };
  }
}

export function bullParts(a: Achievements): BullPartState[] {
  return ORDER.map((part) => {
    const earned = a.earned
      .filter((e) => placeOf(e.milestone).part === part)
      .sort((x, y) => placeOf(x.milestone).threshold - placeOf(y.milestone).threshold);
    return {
      part,
      level: earned.length,
      max: MAX_LEVEL[part],
      earned,
      next: a.next.find((n) => placeOf(n.milestone).part === part) ?? null,
    };
  });
}

/** La pieza cuyo próximo hito está más avanzado en proporción (así se comparan semanas con horas o km). */
export function closestPart(parts: BullPartState[]): BullPartState | null {
  let best: BullPartState | null = null;
  let bestRatio = -1;
  for (const p of parts) {
    if (!p.next || !Number.isFinite(p.next.target) || p.next.target <= 0) continue;
    const ratio = p.next.current / p.next.target;
    if (ratio > bestRatio) {
      best = p;
      bestRatio = ratio;
    }
  }
  return best;
}
