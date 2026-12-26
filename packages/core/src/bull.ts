// El toro que se arma con tus logros (UX-3, ADR 0030): cada familia de hitos es una pieza y cada hito ganado, un nivel.
// Sale siempre de achievements() (ADR 0022): no se guarda nada. Puro.
import { ACHIEVEMENTS, type Achievements, type EarnedMilestone, type Milestone, type NextMilestone, type SessionSport } from "./achievements";

/**
 * Cuernos (racha), cabeza (horas), antiparras (km nadados), cintillo (km trotados), cencerro (desnivel) y, por sesiones
 * (ADR 0041), pelota (tenis), bufanda (fútbol) y barra (gimnasio o peso corporal).
 */
export type BullPart = "horns" | "head" | "goggles" | "headband" | "bell" | "ball" | "scarf" | "barbell";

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

export const BULL_MAX_LEVEL: Record<BullPart, number> = {
  horns: ACHIEVEMENTS.STREAK_WEEKS.length,
  head: ACHIEVEMENTS.TOTAL_HOURS.length,
  goggles: ACHIEVEMENTS.SWIM_KM.length,
  headband: ACHIEVEMENTS.RUN_KM.length,
  bell: ACHIEVEMENTS.HIKE_ELEVATION_M.length,
  ball: ACHIEVEMENTS.SPORT_SESSIONS.length,
  scarf: ACHIEVEMENTS.SPORT_SESSIONS.length,
  barbell: ACHIEVEMENTS.SPORT_SESSIONS.length,
};
const ORDER: readonly BullPart[] = ["horns", "head", "goggles", "headband", "bell", "ball", "scarf", "barbell"];
const SESSION_PART: Record<SessionSport, BullPart> = { tennis: "ball", football: "scarf", strength: "barbell" };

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
    case "sessions":
      return { part: SESSION_PART[m.sport], threshold: m.count };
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
      max: BULL_MAX_LEVEL[part],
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

export type BullLevels = Record<BullPart, number>;

export function bullLevels(parts: BullPartState[]): BullLevels {
  const levels: BullLevels = { horns: 0, head: 0, goggles: 0, headband: 0, bell: 0, ball: 0, scarf: 0, barbell: 0 };
  for (const p of parts) levels[p.part] = p.level;
  return levels;
}

/** Cómo estaba el toro antes y después de un registro, y qué piezas subió. */
export interface BullSteps {
  before: BullLevels;
  after: BullLevels;
  parts: BullPart[];
}

/** null si ese registro no ganó ningún hito. Muestra el toro de ese momento: lo ganado después no cuenta. */
export function bullSteps(a: Achievements, logId: string): BullSteps | null {
  if (logId === "") return null;
  const date = a.earned.find((e) => e.logId === logId)?.date;
  if (date === undefined) return null;
  const all = bullParts(a);
  const before = bullLevels(all);
  const after = bullLevels(all);
  const parts: BullPart[] = [];
  for (const p of all) {
    const own = p.earned.filter((e) => e.logId === logId).length;
    if (own > 0) {
      parts.push(p.part);
      // La posición de su hito más alto, no el conteo del día: otra sesión del mismo día pudo subirla más.
      after[p.part] = Math.max(...p.earned.map((e, i) => (e.logId === logId ? i + 1 : 0)));
      before[p.part] = after[p.part] - own;
    } else {
      after[p.part] = p.earned.filter((e) => e.date <= date).length;
      before[p.part] = after[p.part];
    }
  }
  return { before, after, parts };
}
