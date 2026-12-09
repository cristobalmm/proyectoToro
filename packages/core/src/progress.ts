import { addDays, weekStartOf } from "./dates";
import { isValidLog, weekConsistency } from "./metrics";
import type { ISODate, SessionLog, SportId } from "./types";

/**
 * Progreso semanal en DÍAS entrenados (ADR 0017): misma definición que la Constancia de Hoy
 * (días distintos con un registro válido). Los minutos se muestran como dato, no como meta.
 */
export interface WeekProgress {
  weekStart: ISODate;
  activeDays: number;
  minutes: number;
  /** Meta de días por semana con que se midió. */
  target: number;
  met: boolean;
  /** La semana actual: todavía no termina. */
  inProgress: boolean;
  /** Semana anterior a la primera actividad registrada: no es una semana "fallida". */
  beforeStart: boolean;
}

/**
 * Días entrenados por semana de las últimas `weeks` semanas (de la más antigua a la actual), contra `targetDays`.
 * Se ignoran registros inválidos y futuros. Una meta fuera de 1–7 nunca se cumple.
 */
export function weeklyProgress(
  logs: SessionLog[],
  today: ISODate,
  targetDays: number,
  weeks = 8,
  /** Fecha de la primera actividad del usuario (si se omite, la del primer registro válido entregado). */
  firstActivity?: ISODate,
): WeekProgress[] {
  const valid = logs.filter((l) => isValidLog(l) && l.date <= today);
  const current = weekStartOf(today);
  const first = firstActivity ?? valid.reduce<ISODate | undefined>((min, l) => (!min || l.date < min ? l.date : min), undefined);
  const firstWeek = first ? weekStartOf(first) : undefined;
  return Array.from({ length: weeks }, (_, i) => {
    const weekStart = addDays(current, -7 * (weeks - 1 - i));
    const weekEnd = addDays(weekStart, 7);
    const last = addDays(weekStart, 6) < today ? addDays(weekStart, 6) : today;
    const { activeDays, met } = weekConsistency(valid, weekStart, last, targetDays);
    const minutes = valid.filter((l) => l.date >= weekStart && l.date < weekEnd).reduce((s, l) => s + l.durationMin, 0);
    return {
      weekStart,
      activeDays,
      minutes,
      target: targetDays,
      met,
      inProgress: weekStart === current,
      beforeStart: firstWeek === undefined ? weekStart !== current : weekStart < firstWeek,
    };
  });
}

export interface PersonalRecords {
  /** Sesión más larga de cada deporte, de mayor a menor. */
  longestBySport: { sportId: SportId; durationMin: number; date: ISODate }[];
  bestWeek: { weekStart: ISODate; minutes: number } | null;
  totalMinutes: number;
}

/** Marcas personales a partir de todos los registros. */
export function personalRecords(all: SessionLog[]): PersonalRecords {
  const logs = all.filter(isValidLog);
  const longest = new Map<SportId, { sportId: SportId; durationMin: number; date: ISODate }>();
  const byWeek = new Map<ISODate, number>();
  let totalMinutes = 0;

  for (const l of logs) {
    totalMinutes += l.durationMin;
    const prev = longest.get(l.sportId);
    if (!prev || l.durationMin > prev.durationMin) longest.set(l.sportId, { sportId: l.sportId, durationMin: l.durationMin, date: l.date });
    const ws = weekStartOf(l.date);
    byWeek.set(ws, (byWeek.get(ws) ?? 0) + l.durationMin);
  }

  let bestWeek: PersonalRecords["bestWeek"] = null;
  for (const [weekStart, minutes] of byWeek) {
    if (!bestWeek || minutes > bestWeek.minutes) bestWeek = { weekStart, minutes };
  }

  return {
    longestBySport: [...longest.values()].sort((a, b) => b.durationMin - a.durationMin),
    bestWeek,
    totalMinutes,
  };
}

export interface ProgressOverview {
  /** Semanas terminadas DENTRO DE LA VENTANA, desde la primera con registros. */
  completedWeeks: number;
  metCount: number;
  /** Promedio de días entrenados por semana (1 decimal). */
  avgDays: number;
  avgMinutes: number;
  /** Días promedio de la mitad reciente vs. la anterior (mismo tamaño); null si hay menos de 4 semanas. */
  trend: "up" | "down" | "flat" | null;
  /** ¿Tiene registros alguna vez (aunque sea fuera de la ventana)? */
  hasHistory: boolean;
}

/**
 * Resumen honesto para el encabezado de Progreso, sobre la ventana de semanas entregada.
 * Cuenta desde la primera semana con registros: las semanas previas no se cuentan como "fallidas".
 */
export function progressSummary(weeks: WeekProgress[], hasHistory = weeks.some((w) => w.activeDays > 0)): ProgressOverview {
  const done = weeks.filter((w) => !w.inProgress);
  const firstActive = done.findIndex((w) => w.activeDays > 0);
  const active = firstActive === -1 ? [] : done.slice(firstActive);

  const mean = (ws: WeekProgress[], f: (w: WeekProgress) => number) => (ws.length === 0 ? 0 : ws.reduce((s, w) => s + f(w), 0) / ws.length);
  const avg = (ws: WeekProgress[]) => mean(ws, (w) => w.activeDays);
  let trend: ProgressOverview["trend"] = null;
  if (active.length >= 4) {
    // Mitades del mismo tamaño: si es impar, se descarta la semana más antigua sobrante.
    const half = Math.floor(active.length / 2);
    const before = avg(active.slice(active.length - 2 * half, active.length - half));
    const recent = avg(active.slice(active.length - half));
    if (before === 0) trend = recent > 0 ? "up" : "flat";
    else if (recent > before * 1.1) trend = "up";
    else if (recent < before * 0.9) trend = "down";
    else trend = "flat";
  }

  return {
    completedWeeks: active.length,
    metCount: active.filter((w) => w.met).length,
    avgDays: Math.round(avg(active) * 10) / 10,
    avgMinutes: Math.round(mean(active, (w) => w.minutes)),
    trend,
    hasHistory,
  };
}

/** Deporte con más minutos entre `from` y `to` (inclusive); en empate, el registrado más recientemente. */
export function dominantSportInRange(logs: SessionLog[], from: ISODate, to: ISODate): SportId | null {
  const totals = new Map<SportId, { minutes: number; last: ISODate }>();
  for (const l of logs) {
    if (!isValidLog(l) || l.date < from || l.date > to) continue;
    const t = totals.get(l.sportId) ?? { minutes: 0, last: l.date };
    totals.set(l.sportId, { minutes: t.minutes + l.durationMin, last: l.date > t.last ? l.date : t.last });
  }
  let best: { sport: SportId; minutes: number; last: ISODate } | null = null;
  for (const [sport, t] of totals) {
    if (!best || t.minutes > best.minutes || (t.minutes === best.minutes && t.last > best.last)) best = { sport, ...t };
  }
  return best?.sport ?? null;
}
