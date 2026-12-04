import type { ISODate } from "./types";

/**
 * Fechas como texto ISO (YYYY-MM-DD), calculadas en UTC para que el resultado no dependa
 * de la zona horaria del servidor. La "fecha de hoy" del usuario la decide la app (zona del perfil).
 */

export function addDays(date: ISODate, days: number): ISODate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Día de la semana con lunes = 0 … domingo = 6 (igual que la tabla `availability`). */
export function weekdayOf(date: ISODate): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** Lunes de la semana a la que pertenece `date`. */
export function weekStartOf(date: ISODate): ISODate {
  return addDays(date, -weekdayOf(date));
}

/** Las 7 fechas de la semana que parte en `weekStart`. */
export function datesOfWeek(weekStart: ISODate): ISODate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}
