import { isIsoDate } from "./dates";
import type { ISODate, PlannedSession } from "./types";

/**
 * Por qué se reacomoda el plan (ADR 0017 §4, ADR 0035).
 * "late_log" nunca sale de `adaptCheck`: lo pone quien registra algo de la semana anterior que choca con esta.
 */
export type AdaptReason = "missed" | "unmarked" | "extra_day" | "late_log";

/**
 * ¿Hay que reacomodar lo que queda de la semana? Puro: sin I/O.
 * - Como máximo una vez al día: solo si el plan vigente es de un día anterior a hoy.
 * - Solo cuenta lo que pasó entre el día en que se hizo el plan y ayer: `[planDay, today)`.
 * - "missed": marcaste una sesión de esa ventana como no hecha, y ese día no entrenaste.
 * - "unmarked": una sesión de esa ventana quedó sin marcar, y ese día no hay ningún registro. No se sabe si la
 *   hiciste: el plan se reacomoda igual, pero nunca se afirma que faltaste (ADR 0035).
 * - "extra_day": entrenaste un día de la ventana que no tenía una sesión hecha o pendiente.
 */
export function adaptCheck(input: {
  planDay: ISODate;
  today: ISODate;
  /** Lunes de la semana del plan: la ventana nunca empieza antes (si planDay quedó en otra semana). */
  weekStart?: ISODate;
  sessions: PlannedSession[];
  trainedDates: ISODate[];
}): { adapt: boolean; reasons: AdaptReason[] } {
  const { planDay, today } = input;
  if (!isIsoDate(planDay) || !isIsoDate(today) || planDay >= today) return { adapt: false, reasons: [] };
  const from = isIsoDate(input.weekStart) && input.weekStart > planDay ? input.weekStart : planDay;
  const inWindow = (d: unknown): d is ISODate => isIsoDate(d) && d >= from && d < today;

  const trained = new Set(input.trainedDates.filter(inWindow));
  const sessions = input.sessions.filter((s) => inWindow(s.date));
  const covered = new Set(sessions.filter((s) => s.status === "done" || s.status === "pending").map((s) => s.date));

  const without = (status: PlannedSession["status"]) => sessions.some((s) => s.status === status && !trained.has(s.date));
  const extra = [...trained].some((d) => !covered.has(d));

  const reasons: AdaptReason[] = [];
  if (without("skipped")) reasons.push("missed");
  if (without("pending")) reasons.push("unmarked");
  if (extra) reasons.push("extra_day");
  return { adapt: reasons.length > 0, reasons };
}

/**
 * Sesiones de días pasados que quedaron sin marcar, la más reciente primero: son las que la app pregunta
 * ("¿La hiciste?", ADR 0035) en vez de asumir que faltaste. El mismo día conservan su orden.
 */
export function unmarkedSessions<T extends { date: ISODate; status: PlannedSession["status"] }>(sessions: T[], today: ISODate): T[] {
  if (!isIsoDate(today)) return [];
  return sessions
    .filter((s) => s.status === "pending" && isIsoDate(s.date) && s.date < today)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
