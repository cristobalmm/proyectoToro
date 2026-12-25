// La semana anterior en Inicio (ADR 0035): se puede registrar o corregir una semana más. Puro: sin I/O.
import { addDays, unmarkedSessions, validTargetDays, weekConsistency, type SessionLog } from "@coach/core";
import { buildTodayModel, type PreviousWeek, type SessionView, type TodayModel, type WeekPart } from "./today-model";

/** Arma la semana anterior con las mismas reglas que Hoy. Sin plan esa semana no hay nada que corregir: null. */
export function buildPreviousWeek(input: Parameters<typeof buildTodayModel>[0] & { history: SessionLog[] }): PreviousWeek | null {
  if (!input.planId) return null;
  const m = buildTodayModel(input);
  const { activeDays } = weekConsistency(input.history, m.weekStart, addDays(m.weekStart, 6), m.weekTargetDays);
  const { planId, weekStart, days, sessionsByDay, weekTargetDays, cards } = m;
  return { planId, weekStart, days, sessionsByDay, weekTargetDays, cards, summary: previousWeekText(activeDays, weekTargetDays) };
}

const daysText = (n: number) => (n === 1 ? "1 día" : `${n} días`);

export function previousWeekText(activeDays: number, target: number): string {
  if (!validTargetDays(target)) return `La semana pasada quedó con ${daysText(activeDays)} de entrenamiento.`;
  if (activeDays >= target) return `Cumpliste la semana pasada: ${activeDays} de ${daysText(target)}.`;
  return `La semana pasada quedó en ${activeDays} de ${daysText(target)}.`;
}

/** La semana a la que pertenece un día: la anterior o la actual. */
export const weekPartOf = (m: TodayModel, date: string): WeekPart => (m.previousWeek && date < m.weekStart ? m.previousWeek : m);

/** Sesiones sin marcar de las dos semanas, la más reciente primero. */
export function unmarkedOf(m: TodayModel): SessionView[] {
  return unmarkedSessions([m.previousWeek?.sessionsByDay ?? {}, m.sessionsByDay].flatMap((x) => Object.values(x).flat()), m.today);
}
