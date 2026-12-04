// Calendario y motivación — ADR 0003 y ADR 0004. Puro, sin I/O.
import type { AvailabilitySlot, DataSource, ISODate, SessionLog, SportId } from "./types";

export type EventCategory = "busy" | "away" | "high_load" | "active" | "ignore";

export interface CalendarEvent {
  startsAt: string; // ISO datetime
  endsAt: string;
  allDay: boolean;
  category: EventCategory;
}

export interface DayAvailability {
  date: ISODate;
  away: boolean;          // fuera de casa → solo deportes sin requisitos
  availableFacilities: SportRequirement[]; // ej. vacaciones con piscina → ['pool']
  highLoad: boolean;      // semana/día pesado → bajar intensidad
  preference?: string;    // ej. 'sesiones cortas'
  freeSlots: { start: string; end: string }[];
}

export type SportRequirement = "pool" | "court" | "partner";

/** Ajuste del usuario por rango de fechas (ADR 0006). `undefined` = no sobreescribe. */
export interface ContextOverride {
  from: ISODate;
  to: ISODate;
  away?: boolean;
  availableFacilities?: SportRequirement[];
  load?: "normal" | "high";
  preference?: string;
  note?: string;
}

/**
 * Franjas base − eventos busy − días away (ADR 0003), aplicando overrides con prioridad:
 * override del usuario > calendar_rules > clasificación IA > por defecto (ADR 0006).
 */
export function computeAvailability(
  base: AvailabilitySlot[],
  events: CalendarEvent[],
  overrides: ContextOverride[],
  from: ISODate,
  to: ISODate,
): DayAvailability[] {
  // TODO(fase 2)
  throw new Error("not implemented");
}

/** ¿Se puede practicar este deporte ese día? (away + requisitos) */
export function isSportFeasible(requirements: SportRequirement[], day: DayAvailability): boolean {
  // TODO(fase 2)
  throw new Error("not implemented");
}

export interface ProgressSummary {
  sportId?: SportId;
  weeklyMinutes: { weekStart: ISODate; minutes: number }[];
  minutesVsGoal: number;            // 0..1+ respecto a la meta semanal
  streakWeeks: number;              // semanas seguidas cumpliendo la meta mínima
  /** Natación: segundos por 100 m (menor = mejor) */
  paceTrend?: { from: number; to: number; weeks: number };
  personalRecords: { metric: string; value: number; date: ISODate }[];
}

/** Qué campos necesita cada métrica: sin reloj, las métricas de pulso no existen (ADR 0005). */
export const METRIC_REQUIREMENTS = {
  weeklyMinutes: [],
  pacePer100m: ["distanceM"],
  load: ["rpe"],
  hrZones: ["watch.avgHr"],
  swimEfficiency: ["watch.swolf"],
} as const;

export function availableMetrics(sources: DataSource[]): (keyof typeof METRIC_REQUIREMENTS)[] {
  // TODO(fase 3): con solo 'manual' → weeklyMinutes, pacePer100m, load
  throw new Error("not implemented");
}

/** Métricas de progreso que el agente DEBE usar para motivar (ADR 0004). */
export function computeProgress(
  logs: SessionLog[],
  weeklyMinutesGoal: number,
  today: ISODate,
  sportId?: SportId,
): ProgressSummary {
  // TODO(fase 3)
  throw new Error("not implemented");
}

export type AchievementCode =
  | "first_session"
  | "first_2000m"
  | "streak_4_weeks"
  | "pace_record"
  | "minutes_1000";

/** Logros nuevos tras registrar `newLog`. Determinístico. */
export function detectAchievements(
  history: SessionLog[],
  newLog: SessionLog,
  alreadyUnlocked: AchievementCode[],
): AchievementCode[] {
  // TODO(fase 3)
  throw new Error("not implemented");
}

/** Tarjeta post-sesión que produce el agente (salida estructurada). */
export interface SessionFeedbackCard {
  headline: string;
  /** Verdad directa sobre la sesión/semana, aunque no sea agradable (ADR 0004) */
  honestTake: string;
  worked: string[];        // músculos / capacidades
  whyItMatters: string;
  progress: string;        // debe citar un dato real
  nextStep: string;
  achievements: AchievementCode[];
}
