// Qué le suma a tu semana la sesión que acabas de registrar (UX-4, ADR 0031). Puro: sin I/O.
import { weekStartOf } from "./dates";
import { consistencyBase, consistencyStreak, isValidLog, MAX_STREAK_WEEKS, validTargetDays, weekConsistency, type WeekTargets } from "./metrics";
import type { ISODate, SessionLog } from "./types";

/**
 * - `day`: un día más, todavía bajo la meta. - `goal`: con este día se cumple la meta de la semana.
 * - `extra`: un día más, con la meta ya cumplida. - `same_day`: ese día ya contaba.
 * - `no_goal`: esta semana no tiene una meta que se pueda cumplir.
 */
export type WeekStepKind = "day" | "goal" | "extra" | "same_day" | "no_goal";

export interface WeekStep {
  kind: WeekStepKind;
  daysBefore: number;
  daysAfter: number;
  /** La meta de esta semana (la propia si la tiene). */
  targetDays: number;
  streakBefore: number;
  streakAfter: number;
}

/**
 * Qué le sumó a la semana en curso la última sesión registrada en `date` (los registros ya la incluyen).
 * null si ese día no es de esta semana, es futuro o no tiene un registro válido.
 */
export function weekStep(logs: SessionLog[], date: ISODate, today: ISODate, targetDays: number, weekTargets?: WeekTargets): WeekStep | null {
  const weekStart = weekStartOf(today);
  if (date < weekStart || date > today) return null;
  const sameDay = logs.filter((l) => l.date === date && isValidLog(l)).length;
  if (sameDay === 0) return null;

  const base = consistencyBase(logs, weekStart, today, targetDays, weekTargets);
  const target = base.targetDays;
  const daysAfter = weekConsistency(logs, weekStart, today, target).activeDays;
  const daysBefore = sameDay === 1 ? daysAfter - 1 : daysAfter;
  const kind: WeekStepKind = !validTargetDays(target)
    ? "no_goal"
    : sameDay > 1
      ? "same_day"
      : daysBefore >= target
        ? "extra"
        : daysAfter >= target
          ? "goal"
          : "day";
  const streakAfter = consistencyStreak(logs, today, targetDays, MAX_STREAK_WEEKS, weekTargets);
  return { kind, daysBefore, daysAfter, targetDays: target, streakBefore: kind === "goal" ? base.streakBefore : streakAfter, streakAfter };
}
