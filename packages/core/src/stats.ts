import { addDays } from "./dates";
import { sessionLoad } from "./rules";
import type { ISODate, SessionLog } from "./types";

/** Minutos registrados en la semana que parte en `weekStart` (opcionalmente, solo hasta `upTo`). */
export function weekMinutes(logs: SessionLog[], weekStart: ISODate, upTo?: ISODate): number {
  const weekEnd = addDays(weekStart, 7);
  return logs
    .filter((l) => l.date >= weekStart && l.date < weekEnd && (upTo === undefined || l.date <= upTo))
    .reduce((sum, l) => sum + l.durationMin, 0);
}

/** Carga (session-RPE) de las 2 semanas anteriores a `weekStart`, para getConstraints(). */
export function loadHistory(logs: SessionLog[], weekStart: ISODate): { weekStart: ISODate; load: number }[] {
  return [addDays(weekStart, -14), addDays(weekStart, -7)].map((ws) => ({
    weekStart: ws,
    load: logs.filter((l) => l.date >= ws && l.date < addDays(ws, 7)).reduce((s, l) => s + sessionLoad(l), 0),
  }));
}
