import { addDays, weekdayOf } from "./dates";
import { isActive, plannedLoad, RULES } from "./rules";
import type { Constraints, ISODate, PlannedSession, SportId } from "./types";

export interface GeneratePlanInput {
  goal: number;
  /** Minutos ya registrados esta semana. */
  minutesAlreadyDone: number;
  /** Deportes del usuario, en orden de preferencia. */
  sports: { sportId: SportId; typicalDurationMin: number }[];
  constraints: Constraints;
  /** Sesiones de la semana que se conservan (hechas, omitidas o pasadas). Sus días quedan ocupados. */
  existingSessions?: PlannedSession[];
}

/**
 * Plan determinístico v1 (sin IA): reparte sesiones en los días disponibles hasta cubrir lo que falta
 * de la meta. Una sesión por día, alternando deportes, separadas lo más posible, respetando días de
 * descanso y la carga máxima (contando lo existente con la misma fórmula que validatePlan).
 * Si no alcanza, planifica menos: la UI lo dice con honestidad.
 * El resultado SIEMPRE se pasa por validatePlan() junto con las existentes antes de guardarlo.
 */
export function generatePlan(input: GeneratePlanInput): PlannedSession[] {
  const { goal, minutesAlreadyDone, constraints } = input;
  const weekEnd = addDays(constraints.weekStart, 7);
  const existing = (input.existingSessions ?? []).filter((s) => s.date >= constraints.weekStart && s.date < weekEnd);

  // Deportes con duración válida (se recorta al máximo por sesión y por día).
  const cap = Math.min(RULES.maxSessionMinutes, RULES.maxDailyMinutes);
  const sports = input.sports
    .filter((s) => Number.isFinite(s.typicalDurationMin) && s.typicalDurationMin >= 1)
    .map((s) => ({ sportId: s.sportId, durationMin: Math.min(cap, Math.round(s.typicalDurationMin)) }));

  const remaining = goal - minutesAlreadyDone;
  if (remaining <= 0 || sports.length === 0) return [];

  const occupied = new Set(existing.map((s) => s.date));
  const trainingDays = new Set(existing.filter(isActive).map((s) => s.date));
  const candidates = constraints.availableDates.filter((d) => !occupied.has(d));
  const capacity = Math.min(candidates.length, Math.max(0, 7 - constraints.minRestDays - trainingDays.size));
  if (capacity === 0) return [];

  const loadOf = (durationMin: number) =>
    plannedLoad({ date: constraints.weekStart, sportId: "", durationMin, intensity: "moderate", status: "pending" });

  // 1. Qué sesiones: alternando deportes; si uno solo cubre lo que falta, el más corto que lo cubra;
  //    si un deporte excede la carga que queda, se prueba con otro más liviano.
  const picks: { sportId: SportId; durationMin: number }[] = [];
  let minutes = 0;
  let load = existing.filter(isActive).reduce((s, x) => s + plannedLoad(x), 0);
  while (minutes < remaining && picks.length < capacity) {
    const rest = remaining - minutes;
    const prev = picks.at(-1)?.sportId;
    const fits = sports.filter((s) => load + loadOf(s.durationMin) <= constraints.maxWeeklyLoad);
    if (fits.length === 0) break;
    const covering = fits.filter((s) => s.durationMin >= rest).sort((a, b) => a.durationMin - b.durationMin);
    const rotation = fits.filter((s) => s.sportId !== prev);
    const pick =
      covering.find((s) => s.sportId !== prev) ??
      covering[0] ??
      rotation[picks.length % Math.max(1, rotation.length)] ??
      fits[0]!;
    picks.push(pick);
    minutes += pick.durationMin;
    load += loadOf(pick.durationMin);
  }
  if (picks.length === 0) return [];

  // 2. Qué días: repartidos según el CALENDARIO, prefiriendo no quedar pegados a otro día de entrenamiento.
  const chosen = chooseSpreadDates(candidates, picks.length, [...trainingDays]);

  return picks.map((p, i) => ({
    date: chosen[i]!,
    sportId: p.sportId,
    durationMin: p.durationMin,
    intensity: "moderate",
    status: "pending",
  }));
}

/** Elige `k` fechas de `candidates` maximizando la separación entre días de entrenamiento. */
function chooseSpreadDates(candidates: ISODate[], k: number, taken: ISODate[]): ISODate[] {
  const chosen: ISODate[] = [];
  const pos = (d: ISODate) => weekdayOf(d);
  for (let i = 0; i < k; i++) {
    const others = [...taken, ...chosen].map(pos);
    let best: ISODate | undefined;
    let bestScore = -Infinity;
    for (const d of candidates) {
      if (chosen.includes(d)) continue;
      const gap = others.length === 0 ? 7 : Math.min(...others.map((o) => Math.abs(o - pos(d))));
      // Más separación es mejor; en empate, el día más temprano (deja margen al resto de la semana).
      const score = gap * 10 - pos(d) * 0.01;
      if (score > bestScore) {
        bestScore = score;
        best = d;
      }
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen.sort();
}

export interface WeekOutlook {
  goal: number;
  done: number;
  plannedRemaining: number;
  /** Total si cumple todo lo que queda planificado. */
  projected: number;
  reachable: boolean;
  /** Cuánto faltaría aun cumpliendo todo (0 si alcanza). */
  missing: number;
}

/** Proyección honesta de la semana: con lo hecho + lo que queda, ¿se llega a la meta? */
export function weekOutlook(goal: number, done: number, remaining: PlannedSession[]): WeekOutlook {
  const plannedRemaining = remaining.reduce((s, x) => s + x.durationMin, 0);
  const projected = done + plannedRemaining;
  return { goal, done, plannedRemaining, projected, reachable: projected >= goal, missing: Math.max(0, goal - projected) };
}
