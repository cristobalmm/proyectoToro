/**
 * Métricas de la semana (ADR 0016) y MET por sesión (docs/research/conocimiento-deportes.md).
 * Puro: sin I/O. Valores MET del 2024 Adult Compendium of Physical Activities (no se modifican ni promedian).
 */
import { addDays, weekStartOf } from "./dates";
import type { Intensity, ISODate, SessionLog } from "./types";

export interface MetEntry {
  met: number;
  /** Código del Compendium 2024. */
  code: string;
}

/** MET por deporte e intensidad registrada. */
export const MET_TABLE: Record<string, Record<Intensity, MetEntry>> = {
  swimming: { easy: { met: 5.8, code: "18240" }, moderate: { met: 8.0, code: "18290" }, hard: { met: 9.8, code: "18230" } },
  tennis: { easy: { met: 4.5, code: "15685" }, moderate: { met: 6.8, code: "15675" }, hard: { met: 8.0, code: "15676" } },
  running: { easy: { met: 6.0, code: "12010" }, moderate: { met: 7.5, code: "12020" }, hard: { met: 9.3, code: "12050" } },
  bodyweight: { easy: { met: 2.8, code: "02024" }, moderate: { met: 3.8, code: "02022" }, hard: { met: 7.5, code: "02020" } },
};

/**
 * Natación con distancia: el MET sale de la velocidad (m/min), por tramos de las filas de crol del Compendium.
 * Cortes convertidos desde yardas (1 yd = 0,9144 m): 45 yd/min = 41,15 m/min (tope de la fila lenta);
 * 62,5 yd/min = 57,15 m/min (punto medio entre 50 y 75); 90 yd/min = 82,3 m/min (inicio de la fila élite).
 */
export const SWIM_SPEED_BANDS: { maxMPerMin: number; met: number; code: string }[] = [
  { maxMPerMin: 41.15, met: 5.8, code: "18292" },
  { maxMPerMin: 57.15, met: 8.0, code: "18290" },
  { maxMPerMin: 82.3, met: 10.5, code: "18280" },
  { maxMPerMin: Number.POSITIVE_INFINITY, met: 14.5, code: "18294" },
];

/** Duración máxima creíble de una sesión registrada (minutos). Más que eso es un error de ingreso. */
export const MAX_SESSION_MIN = 600;
/**
 * Velocidad máxima creíble nadando (m/min). El récord mundial de 100 m libre es de unos 46 s (~130 m/min);
 * un promedio más rápido que eso es un error de ingreso y no se usa para ritmos, metros ni MET.
 */
export const MAX_SWIM_M_PER_MIN = 130;
/** Distancia máxima creíble de una sesión de natación (m). Igual que la restricción de la base (0013). */
export const MAX_SWIM_DISTANCE_M = 50000;

/** Tramo de velocidad de natación (índice en SWIM_SPEED_BANDS: 0 lento … 3 élite); null si el ritmo no es válido. */
export function swimBand(distanceM: number, durationMin: number): number | null {
  const p = swimPace(distanceM, durationMin);
  return p ? SWIM_SPEED_BANDS.findIndex((b) => p.mPerMin <= b.maxMPerMin) : null;
}

/** Sesiones mínimas por período para mostrar una tendencia de ritmo (con menos, es ruido). */
export const MIN_SESSIONS_FOR_TREND = 3;

/** Registro con duración válida (los datos pueden venir de un import o un reloj, no solo de la app). */
export function isValidLog(l: Pick<SessionLog, "durationMin">): boolean {
  return Number.isFinite(l.durationMin) && l.durationMin > 0 && l.durationMin <= MAX_SESSION_MIN;
}

function validIntensity(x: unknown): x is Intensity {
  return x === "easy" || x === "moderate" || x === "hard";
}

export interface SessionMet extends MetEntry {
  /** De dónde salió: velocidad (natación con distancia), intensidad registrada, o moderado por defecto. */
  basis: "speed" | "intensity" | "default";
}

export function swimPace(distanceM: number, durationMin: number): { mPerMin: number; secPer100m: number } | null {
  if (!Number.isFinite(distanceM) || !Number.isFinite(durationMin) || distanceM <= 0 || durationMin <= 0) return null;
  const mPerMin = distanceM / durationMin;
  if (mPerMin > MAX_SWIM_M_PER_MIN) return null;
  return { mPerMin, secPer100m: (durationMin * 60 * 100) / distanceM };
}

export function sessionMet(log: Pick<SessionLog, "sportId" | "durationMin" | "distanceM" | "intensity">): SessionMet | null {
  const table = MET_TABLE[log.sportId];
  if (!table) return null;
  if (log.sportId === "swimming" && log.distanceM !== undefined) {
    const pace = swimPace(log.distanceM, log.durationMin);
    if (pace) {
      const band = SWIM_SPEED_BANDS.find((b) => pace.mPerMin <= b.maxMPerMin)!;
      return { met: band.met, code: band.code, basis: "speed" };
    }
  }
  if (validIntensity(log.intensity)) return { ...table[log.intensity], basis: "intensity" };
  return { ...table.moderate, basis: "default" };
}

/** Energía estimada (kcal) = MET × 3,5 × kg / 200 × min. null si el peso no es plausible. */
export function energyKcal(met: number, weightKg: number, durationMin: number): number | null {
  if (![met, weightKg, durationMin].every(Number.isFinite)) return null;
  if (weightKg < 25 || weightKg > 300 || durationMin <= 0 || met <= 0) return null;
  return Math.round(((met * 3.5 * weightKg) / 200) * durationMin);
}

/** Puntos de esfuerzo de una lista de registros: Σ MET × minutos (redondeado). */
export function effortPoints(logs: SessionLog[]): number {
  return logs.filter(isValidLog).reduce((sum, l) => {
    const m = sessionMet(l);
    return sum + (m ? Math.round(m.met * l.durationMin) : 0);
  }, 0);
}

export interface WeekEffort {
  /** Puntos de esta semana hasta hoy. */
  points: number;
  /**
   * Promedio de las 4 semanas anteriores, cada una contada HASTA EL MISMO DÍA de la semana que hoy (comparación
   * justa a mitad de semana). Cuentan también las semanas en 0, pero solo desde la primera actividad registrada
   * (un usuario nuevo no se compara contra semanas en que no usaba la app). null si no hay semanas previas.
   */
  avgPrev4: number | null;
  /** Cuántas semanas entraron al promedio (para explicarlo en el (i)). */
  weeksCounted: number;
}
export function weekEffort(logs: SessionLog[], weekStart: ISODate, today: ISODate): WeekEffort {
  const valid = logs.filter(isValidLog);
  const points = effortPoints(inRange(valid, weekStart, today));
  const first = valid.reduce<ISODate | null>((min, l) => (min === null || l.date < min ? l.date : min), null);
  const dayOffset = Math.max(0, Math.min(6, Math.round((Date.parse(today) - Date.parse(weekStart)) / 864e5)));
  const prev: number[] = [];
  for (let i = 1; i <= 4; i++) {
    const ws = addDays(weekStart, -7 * i);
    if (first === null || addDays(ws, 6) < first) continue;
    prev.push(effortPoints(inRange(valid, ws, addDays(ws, dayOffset))));
  }
  return {
    points,
    avgPrev4: prev.length ? Math.round(prev.reduce((a, b) => a + b, 0) / prev.length) : null,
    weeksCounted: prev.length,
  };
}

export interface WeekConsistency {
  activeDays: number;
  targetDays: number;
  met: boolean;
}
export function weekConsistency(logs: SessionLog[], weekStart: ISODate, today: ISODate, targetDays: number): WeekConsistency {
  const activeDays = new Set(inRange(logs.filter(isValidLog), weekStart, today).map((l) => l.date)).size;
  // Una meta fuera de 1–7 días no se puede cumplir: nunca se marca como cumplida.
  const validTarget = Number.isInteger(targetDays) && targetDays >= 1 && targetDays <= 7;
  return { activeDays, targetDays, met: validTarget && activeDays >= targetDays };
}

/** Semanas seguidas cumpliendo los días meta. La semana en curso suma si ya se cumplió; si no, no rompe la racha. */
export function consistencyStreak(logs: SessionLog[], today: ISODate, targetDays: number, maxWeeks = 52): number {
  if (!Number.isInteger(maxWeeks) || maxWeeks <= 0) return 0;
  const current = weekStartOf(today);
  let streak = weekConsistency(logs, current, today, targetDays).met ? 1 : 0;
  for (let i = 1; streak < maxWeeks; i++) {
    const ws = addDays(current, -7 * i);
    if (!weekConsistency(logs, ws, addDays(ws, 6), targetDays).met) break;
    streak++;
  }
  return Math.min(streak, maxWeeks);
}

export interface SwimPerformance {
  weekMeters: number;
  /** Metros de los últimos 28 días (incluye hoy). */
  monthMeters: number;
  /** Ritmo (s/100 m) de las últimas 3 sesiones con distancia de los últimos 56 días: tiempo total / distancia total. */
  recentSecPer100m: number | null;
  /** Sesiones usadas para el ritmo reciente (0–3). */
  recentCount: number;
  /** Mejor ritmo (s/100 m) de las últimas 8 semanas; null sin datos. */
  bestSecPer100m: number | null;
  /**
   * Ritmo de los últimos 28 días menos el de los 28 anteriores (negativo = más rápido; positivo = más lento).
   * null si alguno de los dos períodos tiene menos de MIN_SESSIONS_FOR_TREND sesiones con distancia.
   */
  trendSecPer100m: number | null;
}
export function swimPerformance(logs: SessionLog[], weekStart: ISODate, today: ISODate): SwimPerformance {
  type Swim = { date: ISODate; distanceM: number; durationMin: number; secPer100m: number };
  const swims: Swim[] = logs
    .filter((l) => l.sportId === "swimming" && l.date <= today && isValidLog(l) && l.distanceM !== undefined)
    .flatMap((l) => {
      const pace = swimPace(l.distanceM!, l.durationMin);
      return pace ? [{ date: l.date, distanceM: l.distanceM!, durationMin: l.durationMin, secPer100m: pace.secPer100m }] : [];
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const between = (from: ISODate, to: ISODate) => swims.filter((x) => x.date >= from && x.date <= to);
  const meters = (from: ISODate) => between(from, today).reduce((sum, x) => sum + x.distanceM, 0);
  // Ritmo de un conjunto: tiempo total / distancia total (una sesión de 3000 m pesa más que una de 200 m).
  const paceOf = (xs: Swim[]) =>
    xs.length ? (xs.reduce((a, x) => a + x.durationMin, 0) * 6000) / xs.reduce((a, x) => a + x.distanceM, 0) : null;

  const last56 = between(addDays(today, -55), today);
  const recent = last56.slice(-3);
  const lastMonth = between(addDays(today, -27), today);
  const prevMonth = between(addDays(today, -55), addDays(today, -28));
  const enough = lastMonth.length >= MIN_SESSIONS_FOR_TREND && prevMonth.length >= MIN_SESSIONS_FOR_TREND;
  const recentPace = paceOf(recent);
  return {
    weekMeters: meters(weekStart),
    monthMeters: meters(addDays(today, -27)),
    recentSecPer100m: recentPace === null ? null : Math.round(recentPace),
    recentCount: recent.length,
    bestSecPer100m: last56.length ? Math.round(Math.min(...last56.map((x) => x.secPer100m))) : null,
    trendSecPer100m: enough ? Math.round(paceOf(lastMonth)! - paceOf(prevMonth)!) : null,
  };
}

export interface TennisSummary {
  sessions: number;
  minutesByIntensity: Record<Intensity, number>;
}
export function tennisSummary(logs: SessionLog[], weekStart: ISODate, today: ISODate): TennisSummary {
  const week = inRange(logs.filter(isValidLog), weekStart, today).filter((l) => l.sportId === "tennis");
  const minutesByIntensity: Record<Intensity, number> = { easy: 0, moderate: 0, hard: 0 };
  for (const l of week) minutesByIntensity[validIntensity(l.intensity) ? l.intensity : "moderate"] += l.durationMin;
  return { sessions: week.length, minutesByIntensity };
}

/** Registros entre `from` y `to` (inclusive). */
function inRange(logs: SessionLog[], from: ISODate, to: ISODate): SessionLog[] {
  return logs.filter((l) => l.date >= from && l.date <= to);
}

