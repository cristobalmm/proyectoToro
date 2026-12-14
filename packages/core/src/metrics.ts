/**
 * Métricas de la semana (ADR 0016) y MET por sesión (docs/research/conocimiento-deportes.md).
 * Puro: sin I/O. Valores MET del 2024 Adult Compendium of Physical Activities (no se modifican ni promedian).
 */
import { addDays, weekStartOf } from "./dates";
import type { Intensity, ISODate, SessionLog, SportId } from "./types";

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
  // ADR 0019 (investigación §6.1). Fútbol: el Compendium solo distingue casual y competitivo.
  football: { easy: { met: 7.0, code: "15610" }, moderate: { met: 7.0, code: "15610" }, hard: { met: 9.5, code: "15605" } },
  hiking: { easy: { met: 3.8, code: "17081" }, moderate: { met: 5.3, code: "17082" }, hard: { met: 6.0, code: "17080" } },
  gym: { easy: { met: 3.5, code: "02054" }, moderate: { met: 5.0, code: "02052" }, hard: { met: 6.0, code: "02050" } },
};

/**
 * Trote con distancia: la velocidad (km/h) elige la fila de "correr a X mph" del Compendium más rápida que NO supere
 * tu velocidad (conservador). Cortes convertidos desde mph (1 mph = 1,609 km/h), investigación §6.1.
 */
export const RUN_SPEED_BANDS: { minKmh: number; met: number; code: string }[] = [
  { minKmh: 6.4, met: 6.5, code: "12028" },
  { minKmh: 6.9, met: 7.8, code: "12029" },
  { minKmh: 8.0, met: 8.5, code: "12030" },
  { minKmh: 8.9, met: 9.0, code: "12045" },
  { minKmh: 9.7, met: 9.3, code: "12050" },
  { minKmh: 10.8, met: 10.5, code: "12060" },
  { minKmh: 11.3, met: 11.0, code: "12070" },
  { minKmh: 12.1, met: 11.8, code: "12080" },
  { minKmh: 12.9, met: 12.0, code: "12090" },
  { minKmh: 13.8, met: 12.5, code: "12100" },
  { minKmh: 14.5, met: 13.0, code: "12110" },
  { minKmh: 15.0, met: 14.8, code: "12115" },
  { minKmh: 17.7, met: 16.8, code: "12130" },
  { minKmh: 19.3, met: 18.5, code: "12132" },
  { minKmh: 20.9, met: 19.8, code: "12134" },
  { minKmh: 22.5, met: 23.0, code: "12135" },
];

/**
 * Trekking con distancia y desnivel: la pendiente promedio (desnivel ÷ distancia) elige la fila de "subir cerros sin
 * carga" (investigación §6.1). Incluye las bajadas, así que la estimación queda baja (conservadora).
 */
export const HIKE_GRADE_BANDS: { maxGradePct: number; met: number; code: string }[] = [
  { maxGradePct: 5, met: 5.3, code: "17034" },
  { maxGradePct: 10, met: 7.0, code: "17035" },
  { maxGradePct: 20, met: 8.8, code: "17036" },
  { maxGradePct: Number.POSITIVE_INFINITY, met: 8.5, code: "17038" },
];

/** Velocidad máxima creíble trotando (km/h); más es un error de ingreso. Igual que la base (0016). */
export const MAX_RUN_KMH = 25;
/** Velocidad máxima creíble de trekking (km/h). */
const MAX_HIKE_KMH = 15;
/** Distancia máxima creíble de una sesión de trote o trekking (m). */
const MAX_LAND_DISTANCE_M = 100000;
/** Desnivel máximo creíble de una sesión de trekking (m). Igual que la base (0016). */
export const MAX_ELEVATION_GAIN_M = 9000;

/** ¿Esa distancia es creíble para ese deporte y ese tiempo? Solo natación, trote y trekking registran distancia. */
export function distancePlausible(sportId: SportId, distanceM: number, durationMin: number): boolean {
  if (![distanceM, durationMin].every(Number.isFinite) || distanceM <= 0 || durationMin <= 0) return false;
  // Comparaciones sin divisiones (como log_distance_ok en la base): 25 km/h justos no se rechazan por redondeo.
  const withinKmh = (max: number) => distanceM * 60 <= max * 1000 * durationMin;
  if (sportId === "swimming") return distanceM <= MAX_SWIM_DISTANCE_M && distanceM <= MAX_SWIM_M_PER_MIN * durationMin;
  if (sportId === "running") return distanceM <= MAX_LAND_DISTANCE_M && withinKmh(MAX_RUN_KMH);
  if (sportId === "hiking") return distanceM <= MAX_LAND_DISTANCE_M && withinKmh(MAX_HIKE_KMH);
  return false;
}

/** ¿Desnivel creíble? Entero entre 0 y 9.000 m y, si hay distancia, no mayor que ella (pendiente ≤ 100%). */
export function elevationPlausible(elevationGainM: number, distanceM: number | null): boolean {
  if (!Number.isInteger(elevationGainM) || elevationGainM < 0 || elevationGainM > MAX_ELEVATION_GAIN_M) return false;
  return distanceM === null || elevationGainM <= distanceM;
}

/** Velocidad trotando: km/h y segundos por km. null si no es creíble. */
export function runSpeed(distanceM: number, durationMin: number): { kmh: number; secPerKm: number } | null {
  if (![distanceM, durationMin].every(Number.isFinite) || distanceM <= 0 || durationMin <= 0) return null;
  if (distanceM * 60 > MAX_RUN_KMH * 1000 * durationMin) return null;
  return { kmh: (distanceM * 60) / (1000 * durationMin), secPerKm: (durationMin * 60 * 1000) / distanceM };
}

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

/** Meta de días por semana válida (la base de datos también la limita a 1–7). */
export function validTargetDays(targetDays: number): boolean {
  return Number.isInteger(targetDays) && targetDays >= 1 && targetDays <= 7;
}

/** Registro con duración válida (los datos pueden venir de un import o un reloj, no solo de la app). */
export function isValidLog(l: Pick<SessionLog, "durationMin">): boolean {
  return Number.isFinite(l.durationMin) && l.durationMin > 0 && l.durationMin <= MAX_SESSION_MIN;
}

function validIntensity(x: unknown): x is Intensity {
  return x === "easy" || x === "moderate" || x === "hard";
}

export interface SessionMet extends MetEntry {
  /**
   * De dónde salió: velocidad (natación o trote con distancia), pendiente (trekking con distancia y desnivel),
   * intensidad registrada, o moderado por defecto.
   */
  basis: "speed" | "grade" | "intensity" | "default";
}

export function swimPace(distanceM: number, durationMin: number): { mPerMin: number; secPer100m: number } | null {
  if (!Number.isFinite(distanceM) || !Number.isFinite(durationMin) || distanceM <= 0 || durationMin <= 0) return null;
  const mPerMin = distanceM / durationMin;
  if (mPerMin > MAX_SWIM_M_PER_MIN) return null;
  return { mPerMin, secPer100m: (durationMin * 60 * 100) / distanceM };
}

export function sessionMet(
  log: Pick<SessionLog, "sportId" | "durationMin" | "distanceM" | "intensity" | "elevationGainM">,
): SessionMet | null {
  const table = MET_TABLE[log.sportId];
  if (!table) return null;
  // Trote con distancia: la fila más rápida que no supere tu velocidad (bajo 6,4 km/h, la intensidad).
  if (log.sportId === "running" && log.distanceM !== undefined) {
    const sp = runSpeed(log.distanceM, log.durationMin);
    const band = sp ? RUN_SPEED_BANDS.filter((b) => b.minKmh <= sp.kmh).at(-1) : undefined;
    if (band && distancePlausible("running", log.distanceM, log.durationMin)) return { met: band.met, code: band.code, basis: "speed" };
  }
  // Trekking con distancia y desnivel: la pendiente promedio elige la fila de "subir cerros".
  if (
    log.sportId === "hiking" &&
    log.distanceM !== undefined &&
    log.elevationGainM !== undefined &&
    distancePlausible("hiking", log.distanceM, log.durationMin) &&
    elevationPlausible(log.elevationGainM, log.distanceM)
  ) {
    const grade = (log.elevationGainM / log.distanceM) * 100;
    const band = HIKE_GRADE_BANDS.find((b) => grade <= b.maxGradePct)!;
    return { met: band.met, code: band.code, basis: "grade" };
  }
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
  return { activeDays, targetDays, met: validTargetDays(targetDays) && activeDays >= targetDays };
}

/** Meta de días de una semana: la propia si la tiene (quitaste o agregaste días, ADR 0018 §4), si no la del perfil. */
export type WeekTargets = Partial<Record<ISODate, number>>;
const targetOf = (ws: ISODate, targetDays: number, weekTargets?: WeekTargets) => weekTargets?.[ws] ?? targetDays;

/**
 * Semanas seguidas cumpliendo los días meta. La semana en curso suma si ya se cumplió; si no, no rompe la racha.
 * Cada semana se mide con su propia meta (`weekTargets`, por lunes) si la tiene; si no, con la del perfil.
 */
export function consistencyStreak(logs: SessionLog[], today: ISODate, targetDays: number, maxWeeks = 52, weekTargets?: WeekTargets): number {
  if (!Number.isInteger(maxWeeks) || maxWeeks <= 0) return 0;
  const current = weekStartOf(today);
  let streak = weekConsistency(logs, current, today, targetOf(current, targetDays, weekTargets)).met ? 1 : 0;
  for (let i = 1; streak < maxWeeks; i++) {
    const ws = addDays(current, -7 * i);
    if (!weekConsistency(logs, ws, addDays(ws, 6), targetOf(ws, targetDays, weekTargets)).met) break;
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
  return sportIntensitySummary(logs, "tennis", weekStart, today);
}

/** Sesiones y minutos por intensidad de un deporte esta semana (sin intensidad válida = moderada). */
export type SportIntensitySummary = TennisSummary;
export function sportIntensitySummary(logs: SessionLog[], sportId: SportId, weekStart: ISODate, today: ISODate): SportIntensitySummary {
  const week = inRange(logs.filter(isValidLog), weekStart, today).filter((l) => l.sportId === sportId);
  const minutesByIntensity: Record<Intensity, number> = { easy: 0, moderate: 0, hard: 0 };
  for (const l of week) minutesByIntensity[validIntensity(l.intensity) ? l.intensity : "moderate"] += l.durationMin;
  return { sessions: week.length, minutesByIntensity };
}

/** Registros entre `from` y `to` (inclusive). */
function inRange(logs: SessionLog[], from: ISODate, to: ISODate): SessionLog[] {
  return logs.filter((l) => l.date >= from && l.date <= to);
}


export interface SportWeekComparison {
  /** Esta semana hasta hoy. */
  current: number;
  /** Promedio de las 4 semanas anteriores cortadas en el mismo día de la semana (criterio de weekEffort). */
  avgPrev4: number | null;
  weeksCounted: number;
}

/**
 * Metros (natación con distancia válida) o minutos de un deporte esta semana, comparados con las 4 semanas
 * anteriores hasta el mismo día. Las semanas en 0 cuentan desde la primera actividad de ESE deporte.
 */
export function sportWeekComparison(
  logs: SessionLog[],
  sportId: string,
  measure: "minutes" | "meters" | "elevation",
  weekStart: ISODate,
  today: ISODate,
): SportWeekComparison {
  const own = logs.filter((l) => l.sportId === sportId && isValidLog(l));
  const amount = (l: SessionLog) =>
    measure === "minutes" ? l.durationMin : measure === "meters" ? validDistance(l) : validElevation(l);
  const sum = (from: ISODate, to: ISODate) => inRange(own, from, to).reduce((acc, l) => acc + amount(l), 0);

  // Primera actividad de ESE deporte que aporta a la medida (en metros: la primera con distancia válida).
  const first = own
    .filter((l) => amount(l) > 0)
    .reduce<ISODate | null>((min, l) => (min === null || l.date < min ? l.date : min), null);
  const dayOffset = Math.max(0, Math.min(6, Math.round((Date.parse(today) - Date.parse(weekStart)) / 864e5)));
  const prev: number[] = [];
  for (let i = 1; i <= 4; i++) {
    const ws = addDays(weekStart, -7 * i);
    if (first === null || addDays(ws, 6) < first) continue;
    prev.push(sum(ws, addDays(ws, dayOffset)));
  }
  return {
    current: sum(weekStart, today),
    avgPrev4: prev.length ? Math.round(prev.reduce((a, b) => a + b, 0) / prev.length) : null,
    weeksCounted: prev.length,
  };
}

/**
 * Distancia que cuenta: natación con ritmo creíble (`swimPace`, como siempre); trote y trekking con velocidad creíble
 * (`distancePlausible`); otros deportes no tienen distancia. 0 si no cuenta.
 */
/** Distancia creíble del registro (m), 0 si no tiene o no es creíble. */
export function validDistance(l: SessionLog): number {
  if (l.distanceM === undefined) return 0;
  if (l.sportId === "swimming") return swimPace(l.distanceM, l.durationMin) ? l.distanceM : 0;
  if (l.sportId === "running" || l.sportId === "hiking") return distancePlausible(l.sportId, l.distanceM, l.durationMin) ? l.distanceM : 0;
  return 0;
}

/** Desnivel anotado que cuenta (solo trekking): creíble y, si hay distancia, con distancia creíble. null si no hay. */
/** Desnivel creíble de una salida de trekking (m), null si no tiene o no es creíble. */
export function elevationOf(l: SessionLog): number | null {
  if (l.sportId !== "hiking" || l.elevationGainM === undefined) return null;
  if (l.distanceM !== undefined && !distancePlausible("hiking", l.distanceM, l.durationMin)) return null;
  return elevationPlausible(l.elevationGainM, l.distanceM ?? null) ? l.elevationGainM : null;
}
const validElevation = (l: SessionLog) => elevationOf(l) ?? 0;

export interface RunPerformance {
  /** Metros de trote con velocidad creíble de lunes a hoy. */
  weekMeters: number;
  /** Ídem, últimos 28 días. */
  monthMeters: number;
  /** Ritmo (s/km) de las últimas 3 salidas con distancia de los últimos 56 días: tiempo total / distancia total. */
  recentSecPerKm: number | null;
  recentCount: number;
  /** Mejor ritmo (s/km) de una salida en los últimos 56 días. */
  bestSecPerKm: number | null;
  /** Ritmo de los últimos 28 días menos el de los 28 anteriores (negativo = más rápido); null con pocos datos. */
  trendSecPerKm: number | null;
}

/** Trote: lo mismo que swimPerformance, por km (ADR 0019 §5, paso 3b). */
export function runPerformance(logs: SessionLog[], weekStart: ISODate, today: ISODate): RunPerformance {
  type Run = { date: ISODate; distanceM: number; durationMin: number; secPerKm: number };
  const runs: Run[] = logs
    .filter(
      (l) =>
        l.sportId === "running" &&
        l.date <= today &&
        isValidLog(l) &&
        l.distanceM !== undefined &&
        distancePlausible("running", l.distanceM, l.durationMin), // incluye el tope de 100 km, como runMeters
    )
    .flatMap((l) => {
      const speed = runSpeed(l.distanceM!, l.durationMin);
      return speed ? [{ date: l.date, distanceM: l.distanceM!, durationMin: l.durationMin, secPerKm: speed.secPerKm }] : [];
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const between = (from: ISODate, to: ISODate) => runs.filter((x) => x.date >= from && x.date <= to);
  const meters = (from: ISODate) => between(from, today).reduce((sum, x) => sum + x.distanceM, 0);
  const paceOf = (xs: Run[]) =>
    xs.length ? (xs.reduce((a, x) => a + x.durationMin, 0) * 60000) / xs.reduce((a, x) => a + x.distanceM, 0) : null;

  const last56 = between(addDays(today, -55), today);
  const recent = last56.slice(-3);
  const lastMonth = between(addDays(today, -27), today);
  const prevMonth = between(addDays(today, -55), addDays(today, -28));
  const enough = lastMonth.length >= MIN_SESSIONS_FOR_TREND && prevMonth.length >= MIN_SESSIONS_FOR_TREND;
  const recentPace = paceOf(recent);
  return {
    weekMeters: meters(weekStart),
    monthMeters: meters(addDays(today, -27)),
    recentSecPerKm: recentPace === null ? null : Math.round(recentPace),
    recentCount: recent.length,
    bestSecPerKm: last56.length ? Math.round(Math.min(...last56.map((x) => x.secPerKm))) : null,
    trendSecPerKm: enough ? Math.round(paceOf(lastMonth)! - paceOf(prevMonth)!) : null,
  };
}

export interface HikePerformance {
  /** Desnivel creíble de lunes a hoy (m). */
  weekElevationM: number;
  /** Ídem, últimos 28 días. */
  monthElevationM: number;
  /** Distancia creíble de lunes a hoy (m). */
  weekMeters: number;
  /** Trekkings válidos esta semana. */
  weekSessions: number;
  /** De ellos, cuántos no tienen un desnivel válido anotado (la lámina lo dice en vez de contarlos como 0). */
  weekWithoutElevation: number;
}

/** Trekking: desnivel y distancia de la semana (ADR 0019 §5, paso 3b). */
export function hikePerformance(logs: SessionLog[], weekStart: ISODate, today: ISODate): HikePerformance {
  const hikes = logs.filter((l) => l.sportId === "hiking" && isValidLog(l));
  const week = inRange(hikes, weekStart, today);
  const month = inRange(hikes, addDays(today, -27), today);
  return {
    weekElevationM: week.reduce((a, l) => a + validElevation(l), 0),
    monthElevationM: month.reduce((a, l) => a + validElevation(l), 0),
    weekMeters: week.reduce((a, l) => a + validDistance(l), 0),
    weekSessions: week.length,
    // Un desnivel 0 anotado (ruta plana) sí es un dato; "sin desnivel" es no haberlo anotado (o uno no creíble).
    weekWithoutElevation: week.filter((l) => elevationOf(l) === null).length,
  };
}

/** Proporción para llenar la piscina/cancha: valor / referencia, entre 0 y 1. 0 si la referencia no es positiva. */
export function fillRatio(value: number, reference: number | null): number {
  if (reference === null || !Number.isFinite(reference) || reference < 0) return 0;
  if (!Number.isFinite(value) || value <= 0) return 0;
  // Promedio 0 y algo hecho: lo superaste (llena), no "vacía".
  if (reference === 0) return 1;
  return Math.min(1, value / reference);
}

export interface ConsistencyOutlook {
  met: boolean;
  /** Días que faltan para la meta. */
  needed: number;
  /** ¿Se alcanza si cumple todos los días que quedan planificados? */
  reachable: boolean;
  /** Días a los que llega si cumple todo lo planificado. */
  maxDays: number;
}

/** Proyección de la constancia: días hechos, meta y días con sesiones planificadas que quedan (hoy incluido). */
export function consistencyOutlook(activeDays: number, targetDays: number, remainingDays: number): ConsistencyOutlook {
  const clean = (x: number) => (Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
  const active = clean(activeDays);
  const remaining = clean(remainingDays);
  // Misma regla que weekConsistency: una meta fuera de 1–7 no se puede cumplir ni proyectar.
  if (!validTargetDays(targetDays)) return { met: false, needed: 0, reachable: false, maxDays: Math.min(7, active + remaining) };
  const met = active >= targetDays;
  return { met, needed: Math.max(0, targetDays - active), reachable: met || active + remaining >= targetDays, maxDays: active + remaining };
}

/** Tope de la racha (semanas). La página carga historial suficiente para calcularla completa. */
export const MAX_STREAK_WEEKS = 52;

export interface ConsistencyBase {
  targetDays: number;
  /** Días con registro esta semana ANTES de hoy. */
  activeBeforeToday: number;
  /** Racha de semanas cumplidas sin contar la semana en curso. */
  streakBefore: number;
}

/**
 * Base para recalcular la constancia en pantalla (registro optimista de hoy) sin repetir reglas fuera del core.
 * `targetDays` del resultado es la meta de ESTA semana (la propia si la tiene, ADR 0018 §4).
 */
export function consistencyBase(
  logs: SessionLog[],
  weekStart: ISODate,
  today: ISODate,
  targetDays: number,
  weekTargets?: WeekTargets,
): ConsistencyBase {
  const weekTarget = targetOf(weekStart, targetDays, weekTargets);
  const yesterday = addDays(today, -1);
  const activeBeforeToday = yesterday >= weekStart ? weekConsistency(logs, weekStart, yesterday, weekTarget).activeDays : 0;
  const streak = consistencyStreak(logs, today, targetDays, MAX_STREAK_WEEKS + 1, weekTargets);
  const currentMet = weekConsistency(logs, weekStart, today, weekTarget).met;
  return { targetDays: weekTarget, activeBeforeToday, streakBefore: Math.min(MAX_STREAK_WEEKS, streak - (currentMet ? 1 : 0)) };
}

export interface LiveConsistency {
  activeDays: number;
  targetDays: number;
  met: boolean;
  streak: number;
  /** Días que quedan con sesiones planificadas (hoy incluido si hoy aún no está hecho). */
  remainingDays: number;
}

/**
 * Constancia según lo que se ve en pantalla. La app solo decide si hoy ya está activo (alguna sesión hecha o un
 * registro de hoy fuera del plan) y si hoy queda algo pendiente; las reglas viven aquí.
 */
export function liveConsistency(
  base: ConsistencyBase & { futureDays: number },
  today: { todayActive: boolean; todayPending: boolean },
): LiveConsistency {
  const activeDays = base.activeBeforeToday + (today.todayActive ? 1 : 0);
  const met = validTargetDays(base.targetDays) && activeDays >= base.targetDays;
  return {
    activeDays,
    targetDays: base.targetDays,
    met,
    streak: Math.min(MAX_STREAK_WEEKS, base.streakBefore + (met ? 1 : 0)),
    remainingDays: base.futureDays + (!today.todayActive && today.todayPending ? 1 : 0),
  };
}
