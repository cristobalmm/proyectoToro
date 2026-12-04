import { classifyEvent, type CalendarKind, type CalendarRule, type EventCategory } from "@coach/core";
import type { IcsOccurrence } from "./ics";

/** Lógica pura de la sincronización (sin BD ni red), para poder testearla. */

const HOUR = 60 * 60 * 1000;
/** Cada cuánto se vuelve a leer un calendario que funciona. */
export const STALE_MS = 3 * HOUR;
/** Espera antes de reintentar un calendario que falló, según cuántas veces seguidas ha fallado. */
const BACKOFF_MS = [15 * 60 * 1000, HOUR, 6 * HOUR];

export interface ConnectionState {
  last_synced_at: string | null;
  last_attempt_at: string | null;
  fail_count: number;
}

export function isDue(c: ConnectionState, now: number, force = false): boolean {
  const since = (t: string | null) => (t ? now - new Date(t).getTime() : Infinity);
  if (c.fail_count > 0) {
    const wait = BACKOFF_MS[Math.min(c.fail_count, BACKOFF_MS.length) - 1]!;
    if (since(c.last_attempt_at) < wait) return false; // ni siquiera con force: evita martillar un link roto
  }
  return force || since(c.last_synced_at) > STALE_MS;
}

export interface EventRow {
  event_id: string;
  provider_updated_at: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  title_hash: string;
  category: EventCategory;
  overridden: boolean;
}

/**
 * Ocurrencias del .ics → filas para `calendar_events`, solo las que se solapan con [from, to)
 * (el mismo criterio con que la RPC borra: así los bordes son consistentes).
 * Respeta las categorías que el usuario corrigió (`overrides`).
 */
export function buildRows(
  occurrences: IcsOccurrence[],
  opts: {
    connectionId: number;
    kind: CalendarKind;
    rules: CalendarRule[];
    overrides: Map<string, EventCategory>;
    from: Date;
    to: Date;
    hashTitle: (title: string) => string;
    now: string;
  },
): EventRow[] {
  const seen = new Set<string>();
  const rows: EventRow[] = [];
  for (const o of occurrences) {
    const eventId = `${opts.connectionId}:${o.key}`;
    if (seen.has(eventId)) continue;
    // Eventos de duración 0 (recordatorios) se guardan con 1 minuto para que el rango no quede vacío.
    const endsAt = o.endsAt > o.startsAt ? o.endsAt : new Date(new Date(o.startsAt).getTime() + 60_000).toISOString();
    if (!(new Date(o.startsAt) < opts.to && new Date(endsAt) > opts.from)) continue;
    seen.add(eventId);
    const override = opts.overrides.get(eventId);
    rows.push({
      event_id: eventId,
      provider_updated_at: o.updatedAt ?? opts.now,
      starts_at: o.startsAt,
      ends_at: endsAt,
      all_day: o.allDay,
      title_hash: opts.hashTitle(o.title),
      category: override ?? classifyEvent({ title: o.title, allDay: o.allDay }, opts.kind, opts.rules),
      overridden: override !== undefined,
    });
  }
  return rows;
}

type Comparable = Pick<EventRow, "event_id" | "starts_at" | "ends_at" | "category">;

/**
 * ¿Cambió algo? `any`: hay que guardar. `relevant`: cambió algo que toca [relFrom, relTo)
 * (de hoy al lunes siguiente), es decir, algo que puede cambiar el plan de esta semana.
 */
export function diffEvents(before: Comparable[], after: Comparable[], relFrom: Date, relTo: Date): { any: boolean; relevant: boolean } {
  const key = (r: Comparable) => `${r.event_id}|${new Date(r.starts_at).toISOString()}|${new Date(r.ends_at).toISOString()}|${r.category}`;
  const a = new Set(before.map(key));
  const b = new Set(after.map(key));
  const changedRows = [...before.filter((r) => !b.has(key(r))), ...after.filter((r) => !a.has(key(r)))];
  return {
    any: changedRows.length > 0,
    relevant: changedRows.some((r) => new Date(r.starts_at) < relTo && new Date(r.ends_at) > relFrom),
  };
}

/** Código de error seguro para guardar y registrar: nunca la URL ni contenido del calendario. */
export function errorCode(e: unknown): string {
  const msg = e instanceof Error ? e.message : "";
  if (/^ics_[a-z0-9_]+$/.test(msg)) return msg;
  if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) return "ics_timeout";
  return "ics_error";
}
