import { addDays, type DayEvent, type EventCategory, type ISODate } from "@coach/core";

/** Fecha y minuto del día de un instante, en la zona horaria del usuario. */
const formatters = new Map<string, Intl.DateTimeFormat>();
/** Crear un Intl.DateTimeFormat es caro: se reutiliza uno por zona horaria. */
function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(tz, f);
  }
  return f;
}

export function localParts(instant: Date, tz: string): { date: ISODate; min: number } {
  const parts = formatterFor(tz).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, min: Number(get("hour")) * 60 + Number(get("minute")) };
}

/** Instante que corresponde a una fecha y hora "de reloj" en una zona horaria (maneja horario de verano). */
export function zonedToInstant(date: ISODate, min: number, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d, Math.floor(min / 60), min % 60);
  // Dos pasadas: la primera estima el desfase, la segunda corrige si cruza un cambio de hora.
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const p = localParts(new Date(t), tz);
    const [py, pm, pd] = p.date.split("-").map(Number) as [number, number, number];
    const asUtc = Date.UTC(py, pm - 1, pd, Math.floor(p.min / 60), p.min % 60);
    t += guess - asUtc;
  }
  return new Date(t);
}

/**
 * Cómo se guarda un evento en `calendar_events`:
 * - con horario: los instantes reales;
 * - de día completo: medianoche UTC del primer día y del día SIGUIENTE al último (fin exclusivo).
 */
export interface StoredEvent {
  allDay: boolean;
  startsAt: string;
  endsAt: string;
  category: EventCategory;
}

export function allDayToStored(startDate: ISODate, endDateInclusive: ISODate): { startsAt: string; endsAt: string } {
  return { startsAt: `${startDate}T00:00:00.000Z`, endsAt: `${addDays(endDateInclusive, 1)}T00:00:00.000Z` };
}

/** Evento guardado → evento del día a día (fechas y minutos locales) para el motor. */
export function toDayEvent(e: StoredEvent, tz: string): DayEvent {
  if (e.allDay) {
    const startDate = new Date(e.startsAt).toISOString().slice(0, 10);
    const endExclusive = new Date(e.endsAt).toISOString().slice(0, 10);
    return { category: e.category, allDay: true, startDate, endDate: addDays(endExclusive, -1) };
  }
  const s = localParts(new Date(e.startsAt), tz);
  const f = localParts(new Date(e.endsAt), tz);
  return { category: e.category, allDay: false, startDate: s.date, endDate: f.date, startMin: s.min, endMin: f.min };
}
