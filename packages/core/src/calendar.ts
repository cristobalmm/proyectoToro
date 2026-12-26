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
  /** Lugares disponibles estando fuera de casa (ajuste del usuario), ej. ["pool"]. */
  facilities: string[];
  /** El usuario dijo que ese día no puede entrenar. */
  blocked: boolean;
}

/** Ajuste del usuario para un rango de fechas (tabla `context_overrides`, ADR 0006). `null`/ausente = no cambia. */
export interface DayOverride {
  dateFrom: ISODate;
  dateTo: ISODate;
  away?: boolean | null;
  facilities?: string[] | null;
  load?: "normal" | "high" | null;
  noTraining?: boolean | null;
}

/**
 * Aplica los ajustes del usuario sobre el contexto del calendario (el usuario manda).
 * Se aplican en orden: si dos ajustes tocan el mismo campo del mismo día, gana el último.
 */
export function applyOverrides(contexts: Record<ISODate, DayContext>, overrides: DayOverride[]): Record<ISODate, DayContext> {
  const out: Record<ISODate, DayContext> = {};
  for (const [d, c] of Object.entries(contexts)) out[d] = { ...c, busy: c.busy.map((b) => ({ ...b })), facilities: [...c.facilities] };
  for (const o of overrides) {
    if (!isIsoDate(o.dateFrom) || !isIsoDate(o.dateTo) || o.dateTo < o.dateFrom) continue;
    for (const [d, c] of Object.entries(out)) {
      if (d < o.dateFrom || d > o.dateTo) continue;
      if (o.away != null) c.away = o.away;
      if (o.facilities != null) c.facilities = [...o.facilities];
      if (o.load === "normal") {
        // "Examen, pero no sobrecargado": se anulan los efectos de evaluación ese día.
        c.noHard = false;
        c.exam = false;
      } else if (o.load === "high") {
        c.noHard = true;
      }
      if (o.noTraining != null) c.blocked = o.noTraining;
    }
  }
  return out;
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

const KIND_WORDS: { words: string[]; kind: CalendarKind }[] = [
  { words: ["examen", "examenes"], kind: "exam" },
  { words: ["interrogacion", "interrogaciones", "prueba", "pruebas", "evaluacion", "evaluaciones"], kind: "quiz" },
];

/** Palabras que no cambian de qué es el calendario ("Mis pruebas 2026"). */
const NEUTRAL_WORDS = new Set(["mi", "mis", "de", "del", "la", "las", "los", "el", "y", "u", "uc", "puc", "universidad", "semestre", "ramos"]);

/**
 * Tipo que se propone según el nombre del calendario (ADR 0046). Solo si el nombre habla únicamente de eso: en
 * "Clases y pruebas", cada clase contaría como evaluación. Ante la duda, `mixed`, que decide evento por evento.
 */
export function suggestKind(calendarName: string): CalendarKind {
  if (calendarName.includes("@")) return "mixed";
  const words = normalizeTitle(calendarName)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !/^\d+$/.test(w) && !NEUTRAL_WORDS.has(w));
  const kinds = words.map((w) => KIND_WORDS.find((k) => k.words.includes(w))?.kind);
  const first = kinds[0];
  return first && kinds.every((k) => k === first) ? first : "mixed";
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
  for (const d of dates) ctx[d] = { away: false, noHard: false, exam: false, busy: [], facilities: [], blocked: false };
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

const toMin = (t: string): number => {
  const [h, m] = t.split(":").map(Number);
  return t.trim() === "" ? Number.NaN : (h ?? 0) * 60 + (m ?? 0);
};

/** Tus franjas de ese día de la semana, en minutos. Las de horas inválidas no cuentan. */
function slotsOf(availability: AvailabilitySlot[], date: ISODate): BusyBlock[] {
  return availability
    .filter((a) => a.weekday === weekdayOf(date))
    .map((a) => ({ startMin: toMin(a.startTime), endMin: toMin(a.endTime) }))
    .filter((b) => Number.isFinite(b.startMin) && Number.isFinite(b.endMin));
}

/** Huecos libres de cada fecha: tus franjas (las que se tocan son una sola) menos lo ocupado, en orden (ADR 0038). */
export function freeWindows(
  contexts: Record<ISODate, DayContext>,
  availability: AvailabilitySlot[],
  dates: ISODate[],
): Record<ISODate, BusyBlock[]> {
  const windowsOf = (date: ISODate): BusyBlock[] => {
    const busy = mergeBlocks(contexts[date]?.busy ?? []);
    return mergeBlocks(slotsOf(availability, date)).flatMap((slot) => {
      const out: BusyBlock[] = [];
      let cursor = slot.startMin;
      for (const b of busy) {
        if (b.endMin <= cursor || b.startMin >= slot.endMin) continue;
        if (b.startMin > cursor) out.push({ startMin: cursor, endMin: b.startMin });
        cursor = b.endMin;
      }
      if (cursor < slot.endMin) out.push({ startMin: cursor, endMin: slot.endMin });
      return out;
    });
  };
  return Object.fromEntries(dates.map((d) => [d, windowsOf(d)]));
}

/** El primer hueco donde cabe la sesión entera (desde `fromMin`, para hoy), o null (ADR 0038). */
export function windowFor(windows: BusyBlock[], durationMin: number, fromMin = 0): BusyBlock | null {
  for (const w of windows) {
    const startMin = Math.max(w.startMin, fromMin);
    if (w.endMin - startMin >= durationMin) return { startMin, endMin: w.endMin };
  }
  return null;
}

/**
 * Aplica el calendario a las restricciones de la semana:
 * - quita fechas donde los bloques ocupados no dejan `RULES.minFreeBlockMinutes` libres seguidos
 *   dentro de alguna franja disponible de ese día de la semana;
 * - multiplica la carga máxima por `RULES.examWeekLoadFactor` si hay examen en la semana;
 * - dice qué días hay examen (`examDates`) y cuánto dura el hueco más largo de cada día (`freeMinutes`, ADR 0038);
 * - completa `awayDates` y `noHardDates` (solo fechas de la semana de `constraints`).
 * - quita los días que el usuario marcó como "no puedo entrenar" (`blocked`);
 * - con `sports`, deriva `placeBoundSports` (necesitan piscina/cancha) y `awayAllowedSports`
 *   (los que sí se pueden hacer un día fuera de casa con esos lugares disponibles, ADR 0014).
 * Debe recibir las restricciones recién salidas de `getConstraints`: aplicarla dos veces
 * reduciría la carga dos veces (y uniría listas de más).
 */
export function applyCalendar(
  constraints: Constraints,
  contexts: Record<ISODate, DayContext>,
  availability: AvailabilitySlot[],
  sports: { sportId: SportId; requirements?: readonly string[] }[] = [],
): Constraints {
  const week = new Set(datesOfWeek(constraints.weekStart));
  const inWeek = Object.entries(contexts).filter(([d]) => week.has(d));
  const windows = freeWindows(contexts, availability, constraints.availableDates);
  const longest = (date: ISODate): number => Math.max(0, ...windows[date]!.map((w) => w.endMin - w.startMin));
  /** ¿Queda algún hueco libre suficiente dentro de alguna franja de ese día? Sin franjas no hay con qué comparar: se mantiene. */
  const hasRoom = (date: ISODate): boolean =>
    (contexts[date]?.busy ?? []).length === 0 || slotsOf(availability, date).length === 0 || longest(date) >= RULES.minFreeBlockMinutes;
  const availableDates = constraints.availableDates.filter((d) => !contexts[d]?.blocked && hasRoom(d));
  const examDates = inWeek.filter(([, c]) => c.exam).map(([d]) => d).sort();

  const union = (base: ISODate[] | undefined, add: ISODate[]) => [...new Set([...(base ?? []), ...add])].sort();

  // Fuera de casa con lugares disponibles (ajuste del usuario): deportes con lugar que sí se pueden hacer.
  const placesOf = (reqs: readonly string[] | undefined) => (reqs ?? []).filter((r) => PLACE_REQUIREMENTS.has(r));
  const placeSports = sports.filter((s) => placesOf(s.requirements).length > 0);
  const awayAllowedSports: Record<ISODate, SportId[]> = { ...(constraints.awayAllowedSports ?? {}) };
  for (const [d, c] of inWeek) {
    if (!c.away || c.facilities.length === 0) continue;
    const ok = placeSports.filter((s) => placesOf(s.requirements).every((r) => c.facilities.includes(r))).map((s) => s.sportId);
    if (ok.length > 0) awayAllowedSports[d] = [...new Set([...(awayAllowedSports[d] ?? []), ...ok])];
  }

  return {
    ...constraints,
    availableDates,
    ...(examDates.length > 0 ? { examDates } : {}),
    freeMinutes: Object.fromEntries(availableDates.filter((d) => longest(d) > 0).map((d) => [d, longest(d)])),
    placeBoundSports: [...new Set([...(constraints.placeBoundSports ?? []), ...placeSports.map((s) => s.sportId)])],
    awayAllowedSports,
    maxWeeklyLoad: examDates.length > 0 ? Math.round(constraints.maxWeeklyLoad * RULES.examWeekLoadFactor) : constraints.maxWeeklyLoad,
    awayDates: union(constraints.awayDates, inWeek.filter(([, c]) => c.away).map(([d]) => d)),
    noHardDates: union(constraints.noHardDates, inWeek.filter(([, c]) => c.noHard).map(([d]) => d)),
  };
}

/** Requisitos que significan "necesita un lugar propio" (un compañero no es un lugar). */
/** Requisitos que son un LUGAR (piscina, canchas, gimnasio); "partner" no lo es. ADR 0019 suma field y gym. */
const PLACE_REQUIREMENTS = new Set(["pool", "court", "field", "gym"]);

/** Deportes que necesitan un lugar (piscina, cancha, gimnasio): se pasan a `Constraints.placeBoundSports`. */
export function placeBoundSportsOf(sports: { sportId: SportId; requirements?: readonly string[] }[]): SportId[] {
  return sports.filter((s) => (s.requirements ?? []).some((r) => PLACE_REQUIREMENTS.has(r))).map((s) => s.sportId);
}
