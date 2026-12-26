import ICAL from "ical.js";
import { addDays, type ISODate } from "@coach/core";
import { allDayToStored, zonedToInstant } from "./local";

/** Una ocurrencia concreta de un evento del .ics, lista para guardar (ver `StoredEvent`). */
export interface IcsOccurrence {
  /** Identificador estable: UID + inicio de la ocurrencia (los eventos repetidos comparten UID). */
  key: string;
  title: string;
  allDay: boolean;
  startsAt: string;
  endsAt: string;
  updatedAt: string | null;
}

/** Nombre que el calendario trae en su encabezado (X-WR-CALNAME); "" si no trae. No lee eventos. */
export function calendarName(text: string): string {
  const head = text.split(/^BEGIN:VEVENT/m, 1)[0]!.replace(/\r?\n[ \t]/g, "");
  const raw = /^X-WR-CALNAME(?:;[^:\r\n]*)?:(.*)$/im.exec(head)?.[1] ?? "";
  return raw.replace(/\\n/gi, " ").replace(/\\([\\;,])/g, "$1").trim();
}

/** Ocurrencias que se aceptan por evento DENTRO del rango (protege de repeticiones absurdas). */
const MAX_IN_RANGE_PER_EVENT = 400;
/** Tope de pasos del iterador por evento (una repetición diaria desde 1970 son ~21.000). */
const MAX_ITERATIONS = 25_000;
/** Tope de pasos por archivo: si se supera, el calendario se rechaza con un código (no se trunca en silencio). */
const MAX_STEPS_PER_FILE = 150_000;
/** Una ocurrencia movida (excepción) puede caer hasta este margen fuera de su fecha original. */
const MOVED_MARGIN_MS = 31 * 864e5;

/**
 * Lee un .ics y devuelve las ocurrencias que se solapan con [from, to).
 * Expande repeticiones (RRULE) con sus excepciones, omite eventos cancelados y respeta las zonas
 * horarias del archivo. Las horas "flotantes" (sin zona) se interpretan en la zona del usuario.
 */
export function parseIcs(text: string, from: Date, to: Date, userTz: string): IcsOccurrence[] {
  // El registro de zonas de ical.js es global al proceso: se limpia antes y después,
  // para que el .ics de un usuario nunca cambie las horas de otro.
  ICAL.TimezoneService.reset();
  try {
    const root = new ICAL.Component(ICAL.parse(text));
    for (const tz of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(tz);
    return occurrencesOf(root, from, to, userTz);
  } finally {
    ICAL.TimezoneService.reset();
  }
}

function occurrencesOf(root: ICAL.Component, from: Date, to: Date, userTz: string): IcsOccurrence[] {
  const vevents = root.getAllSubcomponents("vevent");
  // Las excepciones (RECURRENCE-ID) se asocian a su evento repetido. Varios eventos sueltos con el mismo UID
  // (pasa en algunas exportaciones) se conservan todos; una excepción sin su evento original queda como evento suelto.
  const events: ICAL.Event[] = [];
  const recurringByUid = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  for (const v of vevents) {
    const ev = new ICAL.Event(v);
    if (!ev.uid) continue;
    if (ev.isRecurrenceException()) exceptions.push(ev);
    else {
      events.push(ev);
      if (ev.isRecurring() && !recurringByUid.has(ev.uid)) recurringByUid.set(ev.uid, ev);
    }
  }
  for (const ex of exceptions) {
    const master = recurringByUid.get(ex.uid);
    if (master) master.relateException(ex);
    else events.push(ex);
  }

  const toStored = (start: ICAL.Time, end: ICAL.Time | null): { allDay: boolean; startsAt: string; endsAt: string } => {
    if (start.isDate) {
      const s = start.toString() as ISODate;
      // DTEND de día completo es exclusivo; sin DTEND dura un día.
      const endInclusive = end && end.isDate && end.compare(start) > 0 ? addDays(end.toString(), -1) : s;
      return { allDay: true, ...allDayToStored(s, endInclusive) };
    }
    const instant = (t: ICAL.Time) =>
      t.zone === ICAL.Timezone.localTimezone || !t.zone
        ? zonedToInstant(`${t.year}-${pad(t.month)}-${pad(t.day)}`, t.hour * 60 + t.minute, userTz)
        : t.toJSDate();
    const s = instant(start);
    const e = end ? instant(end) : s;
    return { allDay: false, startsAt: s.toISOString(), endsAt: (e > s ? e : s).toISOString() };
  };

  const overlaps = (o: { startsAt: string; endsAt: string; allDay: boolean }) => {
    const s = new Date(o.startsAt);
    // Un evento de duración 0 cuenta en su instante de inicio.
    const e = new Date(o.endsAt > o.startsAt ? o.endsAt : new Date(s.getTime() + 1).toISOString());
    return s < to && e > from;
  };

  const out: IcsOccurrence[] = [];
  const fromMs = from.getTime();
  let fileSteps = 0;
  const uidCount = new Map<string, number>();
  for (const ev of events) {
    const status = ev.component.getFirstPropertyValue("status");
    const updated = (ev.component.getFirstPropertyValue("last-modified") ?? ev.component.getFirstPropertyValue("dtstamp")) as ICAL.Time | null;
    const updatedAt = updated ? updated.toJSDate().toISOString() : null;

    if (!ev.isRecurring()) {
      if (String(status).toUpperCase() === "CANCELLED" || !ev.startDate) continue;
      const o = toStored(ev.startDate, ev.endDate);
      // Clave estable aunque el evento cambie de hora (así se conserva una categoría corregida por el usuario).
      const rid = ev.isRecurrenceException() ? `|${ev.recurrenceId.toString()}` : "";
      const n = (uidCount.get(ev.uid + rid) ?? 0) + 1;
      uidCount.set(ev.uid + rid, n);
      if (overlaps(o)) out.push({ key: `${ev.uid}${rid}${n > 1 ? `#${n}` : ""}`, title: ev.summary ?? "", updatedAt, ...o });
      continue;
    }

    // Se recorre según la fecha ORIGINAL de cada ocurrencia (no la movida) y se corta pasado `to` + margen.
    // El tope se cuenta solo dentro del rango: una repetición que empezó hace años no se pierde.
    const stopAt = to.getTime() + MOVED_MARGIN_MS;
    const it = ev.iterator();
    let inRange = 0;
    for (let steps = 0, next = it.next(); next && steps < MAX_ITERATIONS && inRange < MAX_IN_RANGE_PER_EVENT; steps++, next = it.next()) {
      if (++fileSteps > MAX_STEPS_PER_FILE) throw new Error("ics_too_complex");
      const original = approxInstant(next);
      if (original > stopAt) break;
      // Muy antes del rango (con margen por si se movió): se salta sin el cálculo caro de detalles y zonas.
      if (original < fromMs - MOVED_MARGIN_MS) continue;
      const d = ev.getOccurrenceDetails(next);
      const itemStatus = d.item.component.getFirstPropertyValue("status");
      if (String(itemStatus).toUpperCase() === "CANCELLED") continue;
      const o = toStored(d.startDate, d.endDate);
      if (!overlaps(o)) continue;
      inRange++;
      out.push({ key: `${ev.uid}|${next.toString()}`, title: d.item.summary ?? "", updatedAt, ...o });
    }
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.key.localeCompare(b.key));
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Instante APROXIMADO (± 1 día) de una fecha original de repetición: se lee el "reloj" como si fuera UTC.
 * Basta para decidir qué saltar o dónde cortar (los márgenes son de semanas) y es muy barato.
 */
function approxInstant(t: ICAL.Time): number {
  return Date.UTC(t.year, t.month - 1, t.day, t.isDate ? 0 : t.hour, t.isDate ? 0 : t.minute);
}
