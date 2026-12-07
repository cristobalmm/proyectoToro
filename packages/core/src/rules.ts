import { addDays, datesOfWeek, isIsoDate, weekdayOf } from "./dates";
import type {
  AvailabilitySlot,
  Constraints,
  ISODate,
  Intensity,
  PlannedSession,
  SessionLog,
  SessionStatus,
  ValidationResult,
  Violation,
  WeekStatus,
  WeeklyPlan,
} from "./types";

/** Parámetros configurables del motor (ver docs/ARCHITECTURE.md §5 y ADR 0011). */
export const RULES = {
  maxWeeklyLoadIncrease: 0.1,
  lowAdherenceThreshold: 0.6,
  minRestDaysPerWeek: 1,
  maxConsecutiveHardDays: 2,
  defaultRpe: 5,
  /** Sin historial confiable, la carga máxima es la de la meta con 50% de holgura. */
  noHistoryLoadFactor: 1.5,
  maxSessionMinutes: 300,
  maxDailyMinutes: 180,
  maxSessionsPerDay: 2,
  goalMin: 30,
  goalMax: 600,
  /** En semana de examen, la carga máxima se multiplica por este factor (ADR 0012). */
  examWeekLoadFactor: 0.7,
  /** Minutos libres seguidos dentro de una franja para que el día cuente como disponible. */
  minFreeBlockMinutes: 45,
} as const;

/** RPE estimado de una sesión planificada según su intensidad. */
export const INTENSITY_RPE: Record<Intensity, number> = { easy: 3, moderate: 5, hard: 7 };
const STATUSES: SessionStatus[] = ["pending", "done", "skipped", "moved"];

/** Sesiones que cuentan como entrenamiento (las omitidas o movidas no). */
export function isActive(s: PlannedSession): boolean {
  return s.status === "pending" || s.status === "done";
}

/** Carga de una sesión realizada = duración × RPE (session-RPE). */
export function sessionLoad(log: SessionLog): number {
  return log.durationMin * (log.rpe ?? RULES.defaultRpe);
}

/** Carga estimada de una sesión planificada (0 si la intensidad no es válida; validatePlan la rechaza). */
export function plannedLoad(s: PlannedSession): number {
  return s.durationMin * (INTENSITY_RPE[s.intensity] ?? 0);
}

/** Estado de la semana a partir del plan y los registros. */
export function computeWeekStatus(plan: WeeklyPlan, logs: SessionLog[], today: ISODate): WeekStatus {
  const weekEnd = addDays(plan.weekStart, 7);
  const inWeek = (d: ISODate) => d >= plan.weekStart && d < weekEnd;
  const weekLogs = logs.filter((l) => inWeek(l.date));
  const sessions = plan.sessions.filter((s) => inWeek(s.date));

  const done = sessions.filter((s) => s.status === "done").length;
  // "Vencidas": hechas, omitidas o pendientes de un día que ya pasó. Las movidas no cuentan.
  const due = sessions.filter((s) => s.status === "done" || s.status === "skipped" || (s.status === "pending" && s.date < today)).length;

  return {
    minutesDone: weekLogs.reduce((sum, l) => sum + l.durationMin, 0),
    loadDone: weekLogs.reduce((sum, l) => sum + sessionLoad(l), 0),
    adherence: due === 0 ? 1 : done / due,
    remainingSessions: sessions.filter((s) => s.status === "pending" && s.date >= today),
  };
}

/**
 * Restricciones para (re)planificar desde `fromDate` hasta el domingo.
 * Carga máxima (ADR 0011):
 * - Con las 2 semanas anteriores en el historial: su promedio +10%, pero nunca menos que la carga
 *   de la meta del usuario (el +10% limita subir POR SOBRE la meta, no impide alcanzarla).
 * - Sin ese historial (o con carga 0): la carga de la meta con holgura.
 */
export function getConstraints(
  availability: AvailabilitySlot[],
  history: { weekStart: ISODate; load: number }[],
  weekStart: ISODate,
  fromDate: ISODate,
  weeklyMinutesGoal: number,
  carryHardStreak = 0,
): Constraints {
  const availableWeekdays = new Set(availability.map((a) => a.weekday));
  const availableDates = datesOfWeek(weekStart).filter((d) => d >= fromDate && availableWeekdays.has(weekdayOf(d)));

  const goal = Math.min(RULES.goalMax, Math.max(RULES.goalMin, Number.isFinite(weeklyMinutesGoal) ? weeklyMinutesGoal : RULES.goalMin));
  const goalLoad = goal * RULES.defaultRpe;

  // Solo las 2 semanas inmediatamente anteriores; filas repetidas de una semana se suman.
  const prev = [addDays(weekStart, -14), addDays(weekStart, -7)];
  const loads = prev.map((ws) =>
    history.filter((h) => h.weekStart === ws && Number.isFinite(h.load)).reduce((s, h) => s + Math.max(0, h.load), 0),
  );
  const hasHistory = prev.every((ws) => history.some((h) => h.weekStart === ws));
  const avg = (loads[0]! + loads[1]!) / 2;

  const maxWeeklyLoad =
    hasHistory && avg > 0
      ? Math.max(Math.round(avg * (1 + RULES.maxWeeklyLoadIncrease)), goalLoad)
      : Math.round(goalLoad * RULES.noHistoryLoadFactor);

  return {
    weekStart,
    fromDate,
    availableDates,
    maxWeeklyLoad,
    minRestDays: RULES.minRestDaysPerWeek,
    maxConsecutiveHardDays: RULES.maxConsecutiveHardDays,
    carryHardStreak,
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

type AggregateCheck = {
  rule: string;
  message: string;
  fails: (sessions: PlannedSession[]) => boolean;
  /**
   * Si el pasado YA viola la regla: ¿las sesiones futuras la empeoran? Por defecto, cualquier sesión futura empeora.
   * Así lo ya hecho nunca bloquea planificar el resto de la semana con sesiones que no agravan el problema.
   */
  worsens?: (past: PlannedSession[], future: PlannedSession[]) => boolean;
};

/**
 * Única puerta de entrada para guardar un plan (CLAUDE.md). Recibe TODAS las sesiones de la semana.
 * 1. Forma: restricciones válidas; cada sesión con fecha real de la semana, intensidad, estado y duración válidos.
 * 2. Disponibilidad: desde `fromDate`, solo en días con horario.
 * 3. Reglas de la semana (descanso, días intensos seguidos, carga, tope diario):
 *    el pasado solo cuenta como contexto. Si lo ya ocurrido viola una regla, se acepta un plan
 *    que no agregue sesiones futuras, pero no uno que sume más encima (ADR 0011).
 */
export function validatePlan(sessions: PlannedSession[], constraints: Constraints): ValidationResult {
  const violations: Violation[] = [];

  if (!isIsoDate(constraints.weekStart) || weekdayOf(constraints.weekStart) !== 0 || !isIsoDate(constraints.fromDate) ||
      !Number.isFinite(constraints.maxWeeklyLoad) || constraints.maxWeeklyLoad <= 0) {
    return { ok: false, violations: [{ rule: "invalid_constraints", message: "Restricciones inválidas." }] };
  }

  const weekEnd = addDays(constraints.weekStart, 7);
  const available = new Set(constraints.availableDates);
  const noHard = new Set(constraints.noHardDates ?? []);
  const away = new Set(constraints.awayDates ?? []);
  const placeBound = new Set(constraints.placeBoundSports ?? []);

  sessions.forEach((s, i) => {
    const shapeOk =
      isIsoDate(s.date) &&
      Object.hasOwn(INTENSITY_RPE, s.intensity) &&
      STATUSES.includes(s.status) &&
      typeof s.sportId === "string" && s.sportId.length > 0;
    if (!shapeOk) {
      violations.push({ rule: "invalid_session", message: `La sesión ${i + 1} tiene datos inválidos.`, sessionIndex: i });
      return;
    }
    if (s.date < constraints.weekStart || s.date >= weekEnd) {
      violations.push({ rule: "outside_week", message: `La sesión ${i + 1} no es de esta semana.`, sessionIndex: i });
    }
    if (!Number.isInteger(s.durationMin) || s.durationMin <= 0 || s.durationMin > RULES.maxSessionMinutes) {
      violations.push({ rule: "invalid_duration", message: `La sesión ${i + 1} tiene una duración inválida.`, sessionIndex: i });
    }
    if (s.date >= constraints.fromDate && isActive(s) && !available.has(s.date)) {
      violations.push({ rule: "date_not_available", message: `El ${s.date} no tienes horario disponible.`, sessionIndex: i });
    }
    // Calendario (ADR 0012): solo sesiones por hacer; lo ya hecho es un hecho, no un plan.
    if (s.date >= constraints.fromDate && s.status === "pending") {
      if (s.intensity === "hard" && noHard.has(s.date)) {
        violations.push({ rule: "no_hard_day", message: `El ${s.date} tienes evaluación cerca: nada intenso.`, sessionIndex: i });
      }
      if (away.has(s.date) && placeBound.has(s.sportId) && !(constraints.awayAllowedSports?.[s.date] ?? []).includes(s.sportId)) {
        violations.push({ rule: "away_from_home", message: `El ${s.date} estás fuera de casa.`, sessionIndex: i });
      }
    }
  });
  if (violations.length > 0) return { ok: false, violations };

  const active = sessions.filter(isActive);
  const isPast = (s: PlannedSession) => s.date < constraints.fromDate || s.status === "done";
  const past = active.filter(isPast);
  const future = active.filter((s) => !isPast(s));

  const checks: AggregateCheck[] = [
    {
      rule: "not_enough_rest_days",
      message: `Se necesita al menos ${constraints.minRestDays} día de descanso.`,
      fails: (list) => 7 - new Set(list.map((s) => s.date)).size < constraints.minRestDays,
      // Empeora solo si ocupa un día que hoy está libre.
      worsens: (past, future) => future.some((f) => !past.some((p) => p.date === f.date)),
    },
    {
      rule: "too_many_consecutive_hard_days",
      message: `Más de ${constraints.maxConsecutiveHardDays} días intensos seguidos.`,
      fails: (list) => {
        const hard = new Set(list.filter((s) => s.intensity === "hard").map((s) => s.date));
        let streak = constraints.carryHardStreak ?? 0;
        for (const d of datesOfWeek(constraints.weekStart)) {
          streak = hard.has(d) ? streak + 1 : 0;
          if (streak > constraints.maxConsecutiveHardDays) return true;
        }
        return false;
      },
      // Una sesión moderada no alarga una racha de días intensos.
      worsens: (_past, future) => future.some((f) => f.intensity === "hard"),
    },
    {
      rule: "load_exceeds_max",
      message: `La carga supera el máximo (${constraints.maxWeeklyLoad}).`,
      fails: (list) => list.reduce((sum, s) => sum + plannedLoad(s), 0) > constraints.maxWeeklyLoad,
    },
    {
      rule: "too_much_in_one_day",
      message: `Máximo ${RULES.maxSessionsPerDay} sesiones o ${RULES.maxDailyMinutes} minutos por día.`,
      fails: (list) =>
        datesOfWeek(constraints.weekStart).some((d) => {
          const day = list.filter((s) => s.date === d);
          return day.length > RULES.maxSessionsPerDay || day.reduce((m, s) => m + s.durationMin, 0) > RULES.maxDailyMinutes;
        }),
      // Empeora solo si agrega algo a un día que ya está sobre el límite.
      worsens: (past, future) =>
        future.some((f) => {
          const day = past.filter((p) => p.date === f.date);
          return day.length >= RULES.maxSessionsPerDay || day.reduce((m, s) => m + s.durationMin, 0) + f.durationMin > RULES.maxDailyMinutes;
        }),
    },
  ];

  for (const c of checks) {
    if (!c.fails(active)) continue;
    // Si el pasado ya la viola, se acepta mientras lo futuro no la empeore.
    if (c.fails(past) && !(c.worsens ? c.worsens(past, future) : future.length > 0)) continue;
    violations.push({ rule: c.rule, message: c.message });
  }

  return violations.length === 0 ? { ok: true } : { ok: false, violations };
}
