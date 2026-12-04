/**
 * Calendario → contexto de cada día (ADR 0003 + ADR 0012). Puro: sin I/O.
 * La app convierte los eventos .ics a fechas locales antes de llamar a estas funciones.
 */
import { addDays, datesOfWeek, isIsoDate, weekdayOf } from "./dates";
import { RULES } from "./rules";
import type { AvailabilitySlot, Constraints, ISODate, SportId } from "./types";

/** Tipo que el usuario le asigna a cada calendario conectado. */
export type CalendarKind = "exam" | "quiz" | "busy" | "mixed";

export type EventCategory = "busy" | "away" | "exam" | "quiz" | "active" | "ignore";

export interface CalendarRule {
  /** Texto a buscar en el título (se compara sin tildes ni mayúsculas). */
  pattern: string;
  category: EventCategory;
}

export interface RawEvent {
  title: string;
  allDay: boolean;
}

export interface DayEvent {
  category: EventCategory;
  /** Fecha local de inicio. */
  startDate: ISODate;
  /** Fecha local de término, inclusive (un evento de un día tiene startDate === endDate). */
  endDate: ISODate;
  allDay: boolean;
  /** Minutos desde medianoche (hora local); solo para eventos con horario. */
  startMin?: number;
  /** Minutos desde medianoche del endDate (hora local); solo para eventos con horario. */
  endMin?: number;
}

export interface BusyBlock {
  startMin: number;
  endMin: number;
}

export interface DayContext {
  /** Fuera de casa (sin piscina/cancha propias). */
  away: boolean;
  /** No programar sesiones de intensidad alta. */
  noHard: boolean;
  /** Hay un examen este día (la semana debe bajar su carga). */
  exam: boolean;
  /** Bloques ocupados ese día, ordenados y sin solaparse. */
  busy: BusyBlock[];
}

const DAY_MIN = 24 * 60;

/** Palabras clave (ya normalizadas, palabra completa: "Playa Ancha" sí, "playas" no). El orden importa: away gana sobre examen. */
const KEYWORDS: { words: string[]; category: EventCategory }[] = [
  { words: ["vacaciones", "viaje", "playa"], category: "away" },
  { words: ["examen"], category: "exam" },
  { words: ["interrogacion"], category: "quiz" },
];

export function normalizeTitle(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyEvent(event: RawEvent, kind: CalendarKind, rules: CalendarRule[] = []): EventCategory {
  const title = normalizeTitle(event.title);

  // 1. Reglas del usuario: gana el patrón más largo (en empate, el primero de la lista).
  let best: { len: number; category: EventCategory } | null = null;
  for (const r of rules) {
    const pattern = normalizeTitle(r.pattern);
    if (pattern && title.includes(pattern) && (!best || pattern.length > best.len)) {
      best = { len: pattern.length, category: r.category };
    }
  }
  if (best) return best.category;

  // 2. El tipo del calendario.
  if (kind === "exam") return "exam";
  if (kind === "quiz") return "quiz";

  // 3. Palabras clave.
  const words = new Set(title.split(/[^a-z0-9]+/));
  for (const k of KEYWORDS) if (k.words.some((w) => words.has(w))) return k.category;

  // 4. Por defecto.
  return event.allDay ? "ignore" : "busy";
}

/** Fechas de `start` a `end` inclusive, recortadas a [lo, hi] (no recorre más de lo necesario). */
function datesBetween(start: ISODate, end: ISODate, lo: ISODate, hi: ISODate): ISODate[] {
  const out: ISODate[] = [];
  const from = start > lo ? start : lo;
  const to = end < hi ? end : hi;
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

const clampMin = (m: number | undefined, fallback: number) =>
  Number.isFinite(m) ? Math.min(DAY_MIN, Math.max(0, Math.round(m!))) : fallback;

/**
 * Deja el evento en forma segura: descarta fechas inválidas, trata end < start como un día,
 * y un evento con horario que termina justo a medianoche no toca el día siguiente.
 */
function normalizeEvent(e: DayEvent): DayEvent | null {
  if (!isIsoDate(e.startDate) || !isIsoDate(e.endDate)) return null;
  let endDate = e.endDate < e.startDate ? e.startDate : e.endDate;
  let endMin = e.endMin;
  if (!e.allDay && endDate > e.startDate && clampMin(e.endMin, DAY_MIN) === 0) {
    endDate = addDays(endDate, -1);
    endMin = DAY_MIN;
  }
  return { ...e, endDate, startMin: clampMin(e.startMin, 0), endMin: clampMin(endMin, DAY_MIN) };
}

/** Bloques que ocupa el evento en cada fecha (día completo o con horario, incluso cruzando medianoche). */
function blocksOf(e: DayEvent, lo: ISODate, hi: ISODate): [ISODate, BusyBlock][] {
  return datesBetween(e.startDate, e.endDate, lo, hi).map((d) => {
    if (e.allDay) return [d, { startMin: 0, endMin: DAY_MIN }];
    const startMin = d === e.startDate ? (e.startMin ?? 0) : 0;
    const endMin = d === e.endDate ? (e.endMin ?? DAY_MIN) : DAY_MIN;
    return [d, { startMin, endMin }];
  });
}

function mergeBlocks(blocks: BusyBlock[]): BusyBlock[] {
  const sorted = blocks.filter((b) => b.endMin > b.startMin).sort((a, b) => a.startMin - b.startMin);
  const out: BusyBlock[] = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    if (last && b.startMin <= last.endMin) last.endMin = Math.max(last.endMin, b.endMin);
    else out.push({ ...b });
  }
  return out;
}

/** Contexto de cada fecha pedida. Las fechas sin eventos tienen un contexto vacío. */
export function dayContexts(events: DayEvent[], dates: ISODate[]): Record<ISODate, DayContext> {
  const ctx: Record<ISODate, DayContext> = {};
  for (const d of dates) ctx[d] = { away: false, noHard: false, exam: false, busy: [] };
  const at = (d: ISODate) => ctx[d];
  const valid = dates.filter(isIsoDate).sort();
  if (valid.length === 0) return ctx;
  const lo = addDays(valid[0]!, -1);
  const hi = valid[valid.length - 1]!;

  for (const raw of events) {
    const e = normalizeEvent(raw);
    if (!e) continue;
    const days = datesBetween(e.startDate, e.endDate, lo, hi);
    switch (e.category) {
      case "away":
        for (const d of days) if (at(d)) at(d)!.away = true;
        break;
      case "exam":
      case "quiz":
        for (const d of [addDays(e.startDate, -1), ...days]) if (at(d)) at(d)!.noHard = true;
        // (el día anterior se marca aunque el evento empiece fuera del rango pedido)
        if (e.category === "exam") for (const d of days) if (at(d)) at(d)!.exam = true;
        // Un examen/interrogación con horario también ocupa ese bloque.
        if (!e.allDay) for (const [d, b] of blocksOf(e, lo, hi)) at(d)?.busy.push(b);
        break;
      case "busy":
        for (const [d, b] of blocksOf(e, lo, hi)) at(d)?.busy.push(b);
        break;
      default:
        break;
    }
  }
  for (const d of dates) ctx[d]!.busy = mergeBlocks(ctx[d]!.busy);
  return ctx;
}

/** ¿Alguna fecha de la semana tiene examen? */
export function hasExamWeek(contexts: Record<ISODate, DayContext>): boolean {
  return Object.values(contexts).some((c) => c.exam);
}

/**
 * Aplica el calendario a las restricciones de la semana:
 * - quita fechas donde los bloques ocupados no dejan `RULES.minFreeBlockMinutes` libres seguidos
 *   dentro de alguna franja disponible de ese día de la semana;
 * - multiplica la carga máxima por `RULES.examWeekLoadFactor` si hay examen en la semana;
 * - completa `awayDates` y `noHardDates` (solo fechas de la semana de `constraints`).
 * Debe recibir las restricciones recién salidas de `getConstraints`: aplicarla dos veces
 * reduciría la carga dos veces.
 */
export function applyCalendar(
  constraints: Constraints,
  contexts: Record<ISODate, DayContext>,
  availability: AvailabilitySlot[],
): Constraints {
  const week = new Set(datesOfWeek(constraints.weekStart));
  const inWeek = Object.entries(contexts).filter(([d]) => week.has(d));
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };

  /** ¿Queda algún hueco libre suficiente dentro de alguna franja de ese día? Sin franjas no hay con qué comparar: se mantiene. */
  const hasRoom = (date: ISODate): boolean => {
    const busy = contexts[date]?.busy ?? [];
    if (busy.length === 0) return true;
    const slots = availability.filter(
      (a) => a.weekday === weekdayOf(date) && Number.isFinite(toMin(a.startTime)) && Number.isFinite(toMin(a.endTime)),
    );
    if (slots.length === 0) return true;
    return slots.some((slot) => {
      let cursor = toMin(slot.startTime);
      const end = toMin(slot.endTime);
      for (const b of busy) {
        if (b.endMin <= cursor || b.startMin >= end) continue;
        if (b.startMin - cursor >= RULES.minFreeBlockMinutes) return true;
        cursor = Math.max(cursor, b.endMin);
      }
      return end - cursor >= RULES.minFreeBlockMinutes;
    });
  };

  const exam = inWeek.some(([, c]) => c.exam);
  const union = (base: ISODate[] | undefined, add: ISODate[]) => [...new Set([...(base ?? []), ...add])].sort();

  return {
    ...constraints,
    availableDates: constraints.availableDates.filter(hasRoom),
    maxWeeklyLoad: exam ? Math.round(constraints.maxWeeklyLoad * RULES.examWeekLoadFactor) : constraints.maxWeeklyLoad,
    awayDates: union(constraints.awayDates, inWeek.filter(([, c]) => c.away).map(([d]) => d)),
    noHardDates: union(constraints.noHardDates, inWeek.filter(([, c]) => c.noHard).map(([d]) => d)),
  };
}

/** Requisitos que significan "necesita un lugar propio" (un compañero no es un lugar). */
const PLACE_REQUIREMENTS = new Set(["pool", "court"]);

/** Deportes que necesitan piscina o cancha: se pasan a `Constraints.placeBoundSports`. */
export function placeBoundSportsOf(sports: { sportId: SportId; requirements?: readonly string[] }[]): SportId[] {
  return sports.filter((s) => (s.requirements ?? []).some((r) => PLACE_REQUIREMENTS.has(r))).map((s) => s.sportId);
}
