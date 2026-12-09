import { isIsoDate } from "./dates";
import type { ISODate, PlannedSession } from "./types";

/** Por qué se reacomoda el plan (ADR 0017 §4). */
export type AdaptReason = "missed" | "extra_day";

/**
 * ¿Hay que reacomodar lo que queda de la semana? Puro: sin I/O.
 * - Como máximo una vez al día: solo si el plan vigente es de un día anterior a hoy.
 * - Solo cuenta lo que pasó entre el día en que se hizo el plan y ayer: `[planDay, today)`.
 * - "missed": una sesión de esa ventana quedó pendiente o se marcó como no hecha, y ese día no entrenaste.
 *   (Si ese día registraste entrenamiento, no se te dice "faltaste": solo no marcaste esa sesión.)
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

  const missed = sessions.some((s) => (s.status === "pending" || s.status === "skipped") && !trained.has(s.date));
  const extra = [...trained].some((d) => !covered.has(d));

  const reasons: AdaptReason[] = [];
  if (missed) reasons.push("missed");
  if (extra) reasons.push("extra_day");
  return { adapt: reasons.length > 0, reasons };
}
