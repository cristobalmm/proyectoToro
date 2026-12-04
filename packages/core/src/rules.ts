import { addDays, datesOfWeek, weekdayOf } from "./dates";
import type {
  AvailabilitySlot,
  Constraints,
  ISODate,
  Intensity,
  PlannedSession,
  SessionLog,
  ValidationResult,
  Violation,
  WeekStatus,
  WeeklyPlan,
} from "./types";

/** Parámetros configurables del motor (ver docs/ARCHITECTURE.md §5). */
export const RULES = {
  maxWeeklyLoadIncrease: 0.1,
  lowAdherenceThreshold: 0.6,
  minRestDaysPerWeek: 1,
  maxConsecutiveHardDays: 2,
  defaultRpe: 5,
  /** Sin historial, la carga máxima es la de la meta a RPE por defecto, con 50% de holgura. */
  noHistoryLoadFactor: 1.5,
  maxSessionMinutes: 300,
} as const;

/** RPE estimado de una sesión planificada según su intensidad. */
export const INTENSITY_RPE: Record<Intensity, number> = { easy: 3, moderate: 5, hard: 7 };

/** Carga de una sesión realizada = duración × RPE (session-RPE). */
export function sessionLoad(log: SessionLog): number {
  return log.durationMin * (log.rpe ?? RULES.defaultRpe);
}

/** Carga estimada de una sesión planificada. */
export function plannedLoad(s: PlannedSession): number {
  return s.durationMin * INTENSITY_RPE[s.intensity];
}

/** Estado de la semana a partir del plan y los registros. */
export function computeWeekStatus(plan: WeeklyPlan, logs: SessionLog[], today: ISODate): WeekStatus {
  const weekEnd = addDays(plan.weekStart, 7);
  const weekLogs = logs.filter((l) => l.date >= plan.weekStart && l.date < weekEnd);

  const done = plan.sessions.filter((s) => s.status === "done").length;
  // "Vencidas": las que ya se resolvieron (hechas u omitidas) o cuyo día ya pasó.
  const due = plan.sessions.filter((s) => s.status === "done" || s.status === "skipped" || (s.status === "pending" && s.date < today)).length;

  return {
    minutesDone: weekLogs.reduce((sum, l) => sum + l.durationMin, 0),
    loadDone: weekLogs.reduce((sum, l) => sum + sessionLoad(l), 0),
    adherence: due === 0 ? 1 : done / due,
    remainingSessions: plan.sessions.filter((s) => s.status === "pending" && s.date >= today),
  };
}

/**
 * Restricciones para (re)planificar desde `fromDate` hasta el domingo.
 * Carga máxima: con 2+ semanas de historial, promedio de las últimas 2 + 10%;
 * sin historial suficiente, la carga de la meta con holgura.
 */
export function getConstraints(
  availability: AvailabilitySlot[],
  history: { weekStart: ISODate; load: number }[],
  weekStart: ISODate,
  fromDate: ISODate,
  weeklyMinutesGoal: number,
): Constraints {
  const availableWeekdays = new Set(availability.map((a) => a.weekday));
  const availableDates = datesOfWeek(weekStart).filter((d) => d >= fromDate && availableWeekdays.has(weekdayOf(d)));

  const recent = [...history].sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1)).slice(0, 2);
  const avg = recent.length === 2 ? (recent[0]!.load + recent[1]!.load) / 2 : 0;
  const maxWeeklyLoad =
    avg > 0
      ? Math.round(avg * (1 + RULES.maxWeeklyLoadIncrease))
      : Math.round(weeklyMinutesGoal * RULES.defaultRpe * RULES.noHistoryLoadFactor);

  return {
    weekStart,
    fromDate,
    availableDates,
    maxWeeklyLoad,
    minRestDays: RULES.minRestDaysPerWeek,
    maxConsecutiveHardDays: RULES.maxConsecutiveHardDays,
  };
}

/** Objetivos de la próxima semana según adherencia y carga reciente. */
export function nextWeekTargets(
  _lastWeeks: { load: number; adherence: number; minutes: number }[],
  _weeklyMinutesGoal: number,
): { targetMinutes: number; targetLoad: number } {
  // TODO(fase 3): no subir si adherencia < RULES.lowAdherenceThreshold
  throw new Error("not implemented");
}

/**
 * Única puerta de entrada para guardar un plan (CLAUDE.md). Recibe TODAS las sesiones de la semana
 * (las pasadas también) y revisa: semana correcta, duración, disponibilidad desde `fromDate`,
 * días de descanso, días intensos seguidos y carga semanal.
 */
export function validatePlan(sessions: PlannedSession[], constraints: Constraints): ValidationResult {
  const violations: Violation[] = [];
  const weekEnd = addDays(constraints.weekStart, 7);
  const available = new Set(constraints.availableDates);

  sessions.forEach((s, i) => {
    if (s.date < constraints.weekStart || s.date >= weekEnd) {
      violations.push({ rule: "outside_week", message: `La sesión ${i + 1} no es de esta semana.`, sessionIndex: i });
    }
    if (!Number.isInteger(s.durationMin) || s.durationMin <= 0 || s.durationMin > RULES.maxSessionMinutes) {
      violations.push({ rule: "invalid_duration", message: `La sesión ${i + 1} tiene una duración inválida.`, sessionIndex: i });
    }
    if (s.date >= constraints.fromDate && s.status !== "skipped" && !available.has(s.date)) {
      violations.push({ rule: "date_not_available", message: `El ${s.date} no tienes horario disponible.`, sessionIndex: i });
    }
  });

  const active = sessions.filter((s) => s.status !== "skipped");

  const trainingDays = new Set(active.map((s) => s.date));
  if (7 - trainingDays.size < constraints.minRestDays) {
    violations.push({ rule: "not_enough_rest_days", message: `Se necesita al menos ${constraints.minRestDays} día de descanso.` });
  }

  const hardDays = new Set(active.filter((s) => s.intensity === "hard").map((s) => s.date));
  let streak = 0;
  for (const d of datesOfWeek(constraints.weekStart)) {
    streak = hardDays.has(d) ? streak + 1 : 0;
    if (streak > constraints.maxConsecutiveHardDays) {
      violations.push({ rule: "too_many_consecutive_hard_days", message: `Más de ${constraints.maxConsecutiveHardDays} días intensos seguidos.` });
      break;
    }
  }

  const load = active.reduce((sum, s) => sum + plannedLoad(s), 0);
  if (load > constraints.maxWeeklyLoad) {
    violations.push({ rule: "load_exceeds_max", message: `La carga (${load}) supera el máximo (${constraints.maxWeeklyLoad}).` });
  }

  return violations.length === 0 ? { ok: true } : { ok: false, violations };
}
