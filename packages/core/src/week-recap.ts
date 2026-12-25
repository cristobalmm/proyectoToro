// Cierre de semana (ADR 0039): qué hiciste cada día y qué trabajó, solo con tus registros. Puro: sin I/O ni textos.
import { addDays, datesOfWeek, weekdayOf, weekStartOf } from "./dates";
import type { GymRow } from "./gym";
import { isValidLog, validTargetDays } from "./metrics";
import { daySportMuscles, mergeLoads, MUSCLE_GROUPS, SPORT_MUSCLES, type MuscleGroup, type MuscleLoad } from "./muscles";
import { STRENGTH_SPORTS } from "./planner";
import type { ISODate, SessionLog, SportId } from "./types";

export interface RecapSport extends MuscleLoad {
  sportId: SportId;
  durationMin: number;
  /** Gimnasio: nombres anotados, sin repetir. */
  exercises: string[];
  unknown: boolean;
  cardio: boolean;
}

export interface RecapDay {
  date: ISODate;
  /** Uno por deporte: varias sesiones del mismo deporte ese día se suman. */
  sports: RecapSport[];
}

export interface WeekRecap {
  weekStart: ISODate;
  activeDays: number;
  /** null si esa semana no tiene una meta que se pueda cumplir. */
  targetDays: number | null;
  met: boolean;
  minutes: number;
  days: RecapDay[];
  /** Grupos principales y en cuántos días; ordenados por días. */
  main: { group: MuscleGroup; days: number }[];
  /** Solo de apoyo (nunca principales) en la semana. */
  supportOnly: MuscleGroup[];
  /** Ni principales ni de apoyo. null si no se puede saber (alguna sesión sin ejercicios conocidos). */
  untouched: MuscleGroup[] | null;
  cardioDays: number;
  strengthDays: number;
  /** Diferencia de días con la semana anterior; null si esa semana no tuvo registros. */
  daysVsPrevious: number | null;
}

/**
 * Qué semana cerrar hoy: el domingo la que termina (si no queda nada pendiente hoy); lunes y martes, la anterior.
 * null el resto de los días.
 */
export function recapWeekStart(today: ISODate, pendingToday: boolean): ISODate | null {
  const d = weekdayOf(today);
  if (d === 6) return pendingToday ? null : weekStartOf(today);
  return d <= 1 ? addDays(weekStartOf(today), -7) : null;
}

/** null si la semana no tiene registros válidos: no hay nada que contar. */
export function weekRecap(input: {
  weekStart: ISODate;
  today: ISODate;
  logs: SessionLog[];
  gym: { date: ISODate; rows: GymRow[] }[];
  targetDays: number;
}): WeekRecap | null {
  const { weekStart, today, gym } = input;
  const logs = input.logs.filter((l) => isValidLog(l) && l.date <= today);
  const days: RecapDay[] = datesOfWeek(weekStart).flatMap((date) => {
    const ofDay = logs.filter((l) => l.date === date);
    const sportIds = [...new Set(ofDay.map((l) => l.sportId))];
    const sports = sportIds.map((sportId): RecapSport => {
      const ofSport = ofDay.filter((l) => l.sportId === sportId);
      const { rows, ...muscles } = daySportMuscles(sportId, date, ofSport.length, gym);
      return {
        sportId,
        durationMin: ofSport.reduce((s, l) => s + l.durationMin, 0),
        exercises: [...new Set(rows.map((r) => r.exercise))],
        ...muscles,
        cardio: SPORT_MUSCLES[sportId]?.cardio ?? false,
      };
    });
    return sports.length ? [{ date, sports }] : [];
  });
  if (days.length === 0) return null;

  const perDay = days.map((d) => mergeLoads(d.sports));
  const total = mergeLoads(perDay);
  const main = total.main
    .map((group) => ({ group, days: perDay.filter((d) => d.main.includes(group)).length }))
    .sort((a, b) => b.days - a.days || MUSCLE_GROUPS.indexOf(a.group) - MUSCLE_GROUPS.indexOf(b.group));
  const unknown = days.some((d) => d.sports.some((s) => s.unknown));
  const target = validTargetDays(input.targetDays) ? input.targetDays : null;
  const prevStart = addDays(weekStart, -7);
  const prevDays = new Set(logs.filter((l) => l.date >= prevStart && l.date < weekStart).map((l) => l.date)).size;

  return {
    weekStart,
    activeDays: days.length,
    targetDays: target,
    met: target !== null && days.length >= target,
    minutes: days.reduce((s, d) => s + d.sports.reduce((x, y) => x + y.durationMin, 0), 0),
    days,
    main,
    supportOnly: total.support,
    untouched: unknown ? null : MUSCLE_GROUPS.filter((g) => !total.main.includes(g) && !total.support.includes(g)),
    cardioDays: days.filter((d) => d.sports.some((s) => s.cardio)).length,
    strengthDays: days.filter((d) => d.sports.some((s) => STRENGTH_SPORTS.includes(s.sportId))).length,
    daysVsPrevious: prevDays === 0 ? null : days.length - prevDays,
  };
}
