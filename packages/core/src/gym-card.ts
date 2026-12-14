// Gimnasio, tarjeta y lámina (ADR 0019, paso 5b): volumen de la sesión vs la anterior, nuevos mejores pesos,
// músculos (solo ejercicios con fuente) y volumen de la semana vs las 4 anteriores. Puro.
import { addDays } from "./dates";
import { cleanGymName, exerciseWorked, GYM_EXERCISES, gymVolume, type GymRow } from "./gym";
import { routeKey } from "./routes";
import type { ISODate } from "./types";

export interface GymSession {
  logId: string;
  date: ISODate;
  rows: GymRow[];
}

export interface GymSessionFact {
  /** series × repeticiones × kg de la sesión (sin las filas de peso corporal). */
  volume: number;
  bodyweightRows: number;
  /** Tu última sesión con kg anotados (fecha estrictamente anterior); si ese día hubo varias, se suman (`sessions`). */
  previous: { date: ISODate; volume: number; sessions: number } | null;
  /**
   * Superaste tu mejor kg de días anteriores (`previousKg`). Una sesión del mismo día con igual o más kg lo impide
   * (no sabemos cuál fue primero); nunca se usa como "antes".
   */
  newBests: { exercise: string; kg: number; previousKg: number }[];
  /** Primera vez con peso en ese ejercicio: no es un récord. */
  firstWithWeight: string[];
  /** Ejercicios con fuente (sección 6.2 de la investigación). */
  worked: { exercise: string; muscles: readonly string[]; source: string }[];
}

const catalogName = new Map(GYM_EXERCISES.map((e) => [routeKey(e.name), e.name]));
const hasKg = (r: GymRow) => r.kg !== null && Number.isFinite(r.kg) && r.kg > 0;

export function gymSessionFact(current: GymSession, history: GymSession[], opts: { historyComplete?: boolean } = {}): GymSessionFact {
  const others = history.filter((h) => h.logId !== current.logId);
  const volume = gymVolume(current.rows);

  // Sesión anterior: la fecha más reciente estrictamente anterior con volumen > 0.
  let previous: GymSessionFact["previous"] = null;
  if (volume > 0) {
    const byDate = new Map<ISODate, { volume: number; sessions: number }>();
    for (const h of others) {
      if (h.date >= current.date) continue;
      const v = gymVolume(h.rows);
      if (v <= 0) continue;
      const d = byDate.get(h.date) ?? { volume: 0, sessions: 0 };
      byDate.set(h.date, { volume: d.volume + v, sessions: d.sessions + 1 });
    }
    const last = [...byDate.keys()].sort().pop();
    if (last !== undefined) previous = { date: last, ...byDate.get(last)! };
  }

  // Mejores pesos: "antes" = días anteriores. Lo del mismo día solo bloquea (no sabemos el orden dentro del día).
  const newBests: GymSessionFact["newBests"] = [];
  const firstWithWeight: string[] = [];
  if (opts.historyComplete !== false) {
    const best = new Map<string, number>();
    const sameDay = new Map<string, number>();
    for (const h of others) {
      if (h.date > current.date) continue;
      const target = h.date === current.date ? sameDay : best;
      for (const r of h.rows) {
        if (!hasKg(r)) continue;
        const k = routeKey(r.exercise);
        target.set(k, Math.max(target.get(k) ?? 0, r.kg!));
      }
    }
    // Máximo de la sesión por ejercicio, en orden de la primera fila con peso.
    const mine = new Map<string, { name: string; kg: number }>();
    for (const r of current.rows) {
      if (!hasKg(r)) continue;
      const k = routeKey(r.exercise);
      const seen = mine.get(k);
      if (seen) seen.kg = Math.max(seen.kg, r.kg!);
      else mine.set(k, { name: catalogName.get(k) ?? cleanGymName(r.exercise), kg: r.kg! });
    }
    for (const [k, m] of mine) {
      const prev = best.get(k);
      const today = sameDay.get(k);
      if (prev === undefined) {
        // Primera vez con peso, aunque se repartiera en dos sesiones del mismo día.
        firstWithWeight.push(m.name);
      } else if (m.kg > prev && (today === undefined || m.kg > today)) {
        newBests.push({ exercise: m.name, kg: m.kg, previousKg: prev });
      }
    }
  }

  const worked: GymSessionFact["worked"] = [];
  const seenWorked = new Set<string>();
  for (const r of current.rows) {
    const k = routeKey(r.exercise);
    const w = exerciseWorked(r.exercise);
    if (!w || seenWorked.has(k)) continue;
    seenWorked.add(k);
    worked.push({ exercise: catalogName.get(k)!, muscles: w.muscles, source: w.source });
  }

  return { volume, bodyweightRows: current.rows.filter((r) => r.kg === null).length, previous, newBests, firstWithWeight, worked };
}

/**
 * Volumen de gimnasio esta semana vs el promedio de las 4 anteriores hasta el mismo día (como sportWeekComparison).
 * Las semanas en 0 cuentan desde la primera sesión con volumen.
 */
export function gymWeekVolume(
  sessions: { date: ISODate; rows: GymRow[] }[],
  weekStart: ISODate,
  today: ISODate,
  opts: { historyComplete?: boolean } = {},
): { current: number; avgPrev4: number | null; weeksCounted: number } {
  const withVol = sessions.map((s) => ({ date: s.date, v: gymVolume(s.rows) })).filter((s) => s.date <= today);
  const sum = (from: ISODate, to: ISODate) => withVol.filter((s) => s.date >= from && s.date <= to).reduce((a, s) => a + s.v, 0);
  const first = withVol.filter((s) => s.v > 0).reduce<ISODate | null>((min, s) => (min === null || s.date < min ? s.date : min), null);
  const dayOffset = Math.max(0, Math.min(6, Math.round((Date.parse(today) - Date.parse(weekStart)) / 864e5)));
  const prev: number[] = [];
  for (let i = 1; i <= 4; i++) {
    const ws = addDays(weekStart, -7 * i);
    if (first === null || addDays(ws, 6) < first) continue;
    prev.push(sum(ws, addDays(ws, dayOffset)));
  }
  // Historial cortado: el promedio solo vale si lo cargado alcanza a cubrir las 4 semanas anteriores.
  const oldest = sessions.reduce<ISODate | null>((min, s) => (min === null || s.date < min ? s.date : min), null);
  const covered = opts.historyComplete !== false || (oldest !== null && oldest < addDays(weekStart, -28));
  return {
    current: sum(weekStart, today),
    avgPrev4: covered && prev.length ? Math.round(prev.reduce((a, b) => a + b, 0) / prev.length) : null,
    weeksCounted: covered ? prev.length : 0,
  };
}

/**
 * Sesiones de gimnasio de la semana (hasta hoy): cuántas hay, cuántas tienen volumen, cuántas solo peso corporal y
 * cuántas, pudiendo tener ejercicios (registradas en una sesión del plan), no tienen ninguno anotado.
 */
export function gymWeekCounts(
  logs: { date: ISODate; sportId: string; source?: string }[],
  sessions: { date: ISODate; rows: GymRow[]; tap: boolean }[],
  weekStart: ISODate,
  today: ISODate,
): { weekSessions: number; withVolume: number; bodyweightOnly: number; notLogged: number } {
  const inWeek = (d: ISODate) => d >= weekStart && d <= today;
  const gymLogs = logs.filter((l) => l.sportId === "gym" && inWeek(l.date));
  const week = sessions.filter((s) => inWeek(s.date) && s.rows.length > 0);
  const withVolume = week.filter((s) => gymVolume(s.rows) > 0).length;
  const tapLogs = gymLogs.filter((l) => l.source === "tap").length;
  return {
    weekSessions: gymLogs.length,
    withVolume,
    bodyweightOnly: week.length - withVolume,
    notLogged: Math.max(0, tapLogs - week.filter((s) => s.tap).length),
  };
}
