import { addDays, weekStartOf } from "./dates";
import type { ISODate, SessionLog, SportId } from "./types";

export interface WeekProgress {
  weekStart: ISODate;
  minutes: number;
  goal: number;
  met: boolean;
  /** La semana actual: todavía no termina. */
  inProgress: boolean;
  /** Semana anterior a la primera actividad registrada: no es una semana "fallida". */
  beforeStart: boolean;
}

/**
 * Minutos por semana de las últimas `weeks` semanas (de la más antigua a la actual).
 * `goals`: una meta fija, o un mapa semana → meta (ej. la meta del plan de esa semana), con `fallbackGoal`.
 * Los registros futuros se ignoran.
 */
export function weeklyProgress(
  logs: SessionLog[],
  today: ISODate,
  goals: number | Record<ISODate, number>,
  weeks = 8,
  fallbackGoal = 150,
  /** Fecha de la primera actividad del usuario (si se omite, la del primer registro entregado). */
  firstActivity?: ISODate,
): WeekProgress[] {
  const current = weekStartOf(today);
  const first = firstActivity ?? logs.reduce<ISODate | undefined>((min, l) => (!min || l.date < min ? l.date : min), undefined);
  const firstWeek = first ? weekStartOf(first) : undefined;
  return Array.from({ length: weeks }, (_, i) => {
    const weekStart = addDays(current, -7 * (weeks - 1 - i));
    const weekEnd = addDays(weekStart, 7);
    const minutes = logs
      .filter((l) => l.date >= weekStart && l.date < weekEnd && l.date <= today)
      .reduce((s, l) => s + l.durationMin, 0);
    const goal = typeof goals === "number" ? goals : (goals[weekStart] ?? fallbackGoal);
    return {
      weekStart,
      minutes,
      goal,
      met: minutes >= goal,
      inProgress: weekStart === current,
      beforeStart: firstWeek === undefined ? weekStart !== current : weekStart < firstWeek,
    };
  });
}

/**
 * Semanas cumplidas seguidas, contando hacia atrás desde la última terminada.
 * La semana en curso suma si ya se cumplió; si todavía no, no rompe la racha (aún puede cumplirse).
 * Ojo: el máximo es la cantidad de semanas entregadas (la ventana que se muestra).
 */
export function goalStreak(weeks: WeekProgress[]): number {
  let streak = 0;
  const last = weeks.at(-1);
  if (last?.inProgress && last.met) streak++;
  for (let i = weeks.length - 1; i >= 0; i--) {
    const w = weeks[i]!;
    if (w.inProgress) continue;
    if (!w.met) break;
    streak++;
  }
  return streak;
}

export interface PersonalRecords {
  /** Sesión más larga de cada deporte, de mayor a menor. */
  longestBySport: { sportId: SportId; durationMin: number; date: ISODate }[];
  bestWeek: { weekStart: ISODate; minutes: number } | null;
  totalMinutes: number;
}

/** Marcas personales a partir de todos los registros. */
export function personalRecords(logs: SessionLog[]): PersonalRecords {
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
  avgMinutes: number;
  /** Promedio de la mitad reciente vs. la anterior (mismo tamaño); null si hay menos de 4 semanas. */
  trend: "up" | "down" | "flat" | null;
  /** ¿Tiene registros alguna vez (aunque sea fuera de la ventana)? */
  hasHistory: boolean;
}

/**
 * Resumen honesto para el encabezado de Progreso, sobre la ventana de semanas entregada.
 * Cuenta desde la primera semana con registros: las semanas previas no se cuentan como "fallidas".
 */
export function progressSummary(weeks: WeekProgress[], hasHistory = weeks.some((w) => w.minutes > 0)): ProgressOverview {
  const done = weeks.filter((w) => !w.inProgress);
  const firstActive = done.findIndex((w) => w.minutes > 0);
  const active = firstActive === -1 ? [] : done.slice(firstActive);

  const avg = (ws: WeekProgress[]) => (ws.length === 0 ? 0 : ws.reduce((s, w) => s + w.minutes, 0) / ws.length);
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
    avgMinutes: Math.round(avg(active)),
    trend,
    hasHistory,
  };
}

/** Deporte con más minutos entre `from` y `to` (inclusive); en empate, el registrado más recientemente. */
export function dominantSportInRange(logs: SessionLog[], from: ISODate, to: ISODate): SportId | null {
  const totals = new Map<SportId, { minutes: number; last: ISODate }>();
  for (const l of logs) {
    if (l.date < from || l.date > to) continue;
    const t = totals.get(l.sportId) ?? { minutes: 0, last: l.date };
    totals.set(l.sportId, { minutes: t.minutes + l.durationMin, last: l.date > t.last ? l.date : t.last });
  }
  let best: { sport: SportId; minutes: number; last: ISODate } | null = null;
  for (const [sport, t] of totals) {
    if (!best || t.minutes > best.minutes || (t.minutes === best.minutes && t.last > best.last)) best = { sport, ...t };
  }
  return best?.sport ?? null;
}
