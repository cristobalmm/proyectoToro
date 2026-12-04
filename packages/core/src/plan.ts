import { plannedLoad } from "./rules";
import type { Constraints, ISODate, PlannedSession, SportId } from "./types";

export interface GeneratePlanInput {
  goal: number;
  /** Minutos ya registrados esta semana. */
  minutesAlreadyDone: number;
  /** Deportes del usuario, en orden de preferencia. */
  sports: { sportId: SportId; typicalDurationMin: number }[];
  constraints: Constraints;
  /** Días que ya tienen una sesión (hecha, omitida o que se conserva). */
  blockedDates?: ISODate[];
  /** Carga de las sesiones de la semana que se conservan (cuenta para el máximo). */
  existingLoad?: number;
}

/**
 * Plan determinístico v1 (sin IA): reparte sesiones en los días disponibles hasta cubrir lo que falta
 * de la meta.
 * - Alterna deportes y separa las sesiones lo más posible (no las amontona).
 * - Respeta días de descanso y la carga máxima: si no alcanza, planifica menos (la UI lo dice).
 * El resultado SIEMPRE se debe pasar por validatePlan() antes de guardarlo.
 */
export function generatePlan(input: GeneratePlanInput): PlannedSession[] {
  const { goal, minutesAlreadyDone, sports, constraints } = input;
  const blocked = new Set(input.blockedDates ?? []);
  const remaining = goal - minutesAlreadyDone;
  if (remaining <= 0 || sports.length === 0) return [];

  const candidates = constraints.availableDates.filter((d) => !blocked.has(d));
  const blockedInWeek = [...blocked].filter((d) => d >= constraints.weekStart).length;
  const maxNewDays = Math.max(0, 7 - constraints.minRestDays - blockedInWeek);
  const capacity = Math.min(candidates.length, maxNewDays);

  // ¿Cuántas sesiones (alternando deportes) hacen falta para cubrir lo que queda, sin pasarse de carga?
  const picks: { sportId: SportId; durationMin: number }[] = [];
  let minutes = 0;
  let load = input.existingLoad ?? 0;
  while (minutes < remaining && picks.length < capacity) {
    const rest = remaining - minutes;
    const prev = picks.at(-1)?.sportId;
    // Si un solo deporte cubre lo que falta, el más corto que lo cubra (distinto al anterior si se puede).
    const covering = sports
      .filter((s) => s.typicalDurationMin >= rest)
      .sort((a, b) => a.typicalDurationMin - b.typicalDurationMin);
    const sport =
      covering.find((s) => s.sportId !== prev) ?? covering[0] ?? sports[picks.length % sports.length]!;
    const next = { sportId: sport.sportId, durationMin: sport.typicalDurationMin };
    const nextLoad = plannedLoad({ ...next, date: "", intensity: "moderate", status: "pending" });
    if (load + nextLoad > constraints.maxWeeklyLoad) break;
    picks.push(next);
    minutes += next.durationMin;
    load += nextLoad;
  }
  if (picks.length === 0) return [];

  // Días repartidos de forma pareja entre los candidatos.
  const k = picks.length;
  const n = candidates.length;
  const indices = k === 1 ? [Math.floor((n - 1) / 2)] : picks.map((_, i) => Math.round((i * (n - 1)) / (k - 1)));

  return picks.map((p, i) => ({
    date: candidates[indices[i]!]!,
    sportId: p.sportId,
    durationMin: p.durationMin,
    intensity: "moderate",
    status: "pending",
  }));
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
