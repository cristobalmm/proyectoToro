import type {
  AvailabilitySlot,
  Constraints,
  ISODate,
  PlannedSession,
  SessionLog,
  ValidationResult,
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
} as const;

/** Carga de una sesión = duración × RPE (session-RPE). */
export function sessionLoad(log: SessionLog): number {
  // TODO(fase 2): implementar (usar RULES.defaultRpe si no hay rpe)
  throw new Error("not implemented");
}

/** Estado de la semana a partir del plan y los registros. */
export function computeWeekStatus(
  plan: WeeklyPlan,
  logs: SessionLog[],
  today: ISODate,
): WeekStatus {
  // TODO(fase 2)
  throw new Error("not implemented");
}

/** Restricciones para (re)planificar desde `fromDate` hasta el domingo. */
export function getConstraints(
  availability: AvailabilitySlot[],
  history: { weekStart: ISODate; load: number }[],
  fromDate: ISODate,
): Constraints {
  // TODO(fase 2)
  throw new Error("not implemented");
}

/** Objetivos de la próxima semana según adherencia y carga reciente. */
export function nextWeekTargets(
  lastWeeks: { load: number; adherence: number; minutes: number }[],
  weeklyMinutesGoal: number,
): { targetMinutes: number; targetLoad: number } {
  // TODO(fase 2): no subir si adherencia < RULES.lowAdherenceThreshold
  throw new Error("not implemented");
}

/** Única puerta de entrada para guardar un plan. El agente SIEMPRE pasa por aquí. */
export function validatePlan(
  sessions: PlannedSession[],
  constraints: Constraints,
): ValidationResult {
  // TODO(fase 2): fechas disponibles, carga máx., descanso, días intensos seguidos
  throw new Error("not implemented");
}
