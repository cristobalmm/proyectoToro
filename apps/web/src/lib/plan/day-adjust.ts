import { addDays, type DayOverride, type ISODate } from "@coach/core";

/** Lo que el usuario elige en la hoja al tocar un día (ADR 0014). */
export type DayChoice = "none" | "away" | "home" | "heavy" | "light" | "rest";
export type Facility = "pool" | "court" | "field" | "gym";
/** Instalaciones que se pueden marcar en "Fuera de casa", en el orden en que se muestran. */
export const FACILITIES: Facility[] = ["pool", "court", "field", "gym"];

export const CHOICES: { value: DayChoice; label: string; help: string }[] = [
  { value: "none", label: "Sin ajuste", help: "Se usa lo que diga tu calendario." },
  { value: "away", label: "Fuera de casa", help: "Solo deportes que se puedan hacer donde estés." },
  { value: "home", label: "En casa", help: "Aunque tu calendario diga vacaciones o viaje." },
  { value: "heavy", label: "Día pesado", help: "Nada exigente ese día." },
  { value: "light", label: "Carga normal", help: "Aunque haya evaluación: puede haber intensidad." },
  { value: "rest", label: "No puedo entrenar", help: "El día sale del plan." },
];

export const FACILITY_LABEL: Record<Facility, string> = {
  pool: "Hay piscina",
  court: "Hay cancha de tenis",
  field: "Hay cancha de fútbol",
  gym: "Hay gimnasio",
};

export interface DayAdjustment {
  date: ISODate;
  choice: DayChoice;
  facilities: Facility[];
  /** Solo para "Carga normal": aplicarlo también al día anterior (la víspera de una evaluación). */
  includePrevDay: boolean;
}

/** Una fila de un día para guardar (lo que recibe `save_day_adjustment`). */
export interface RowToSave {
  date: ISODate;
  away: boolean | null;
  available_facilities: Facility[] | null;
  load: "normal" | "high" | null;
  no_training: boolean | null;
}

/** Fila guardada en `context_overrides` (origen "tap"): siempre de un día, con su día de origen. */
export interface StoredRow {
  date_from: ISODate;
  date_to: ISODate;
  anchor_date: ISODate | null;
  away: boolean | null;
  available_facilities: string[] | null;
  load: "normal" | "high" | null;
  no_training: boolean | null;
}

/**
 * Ajuste elegido → filas de un día a guardar ([] para "Sin ajuste").
 * "Carga normal" con la víspera son dos filas: la víspera y el día, ambas del mismo día de origen.
 * La víspera solo se incluye si no es un día pasado.
 */
export function toRows(a: DayAdjustment, today: ISODate): RowToSave[] {
  const row = (date: ISODate, x: Partial<RowToSave>): RowToSave => ({
    date, away: null, available_facilities: null, load: null, no_training: null, ...x,
  });
  switch (a.choice) {
    case "none":
      return [];
    case "away":
      return [row(a.date, { away: true, available_facilities: [...new Set(a.facilities)].sort() })];
    case "home":
      return [row(a.date, { away: false })];
    case "heavy":
      return [row(a.date, { load: "high" })];
    case "light": {
      const prev = addDays(a.date, -1);
      const rows = [row(a.date, { load: "normal" })];
      return a.includePrevDay && prev >= today ? [row(prev, { load: "normal" }), ...rows] : rows;
    }
    case "rest":
      return [row(a.date, { no_training: true })];
  }
}

/** Filas guardadas de un mismo día de origen → lo que se muestra en la hoja. */
export function fromRows(anchor: ISODate, rows: StoredRow[]): DayAdjustment {
  const own = rows.find((r) => r.date_to === anchor);
  const base = { date: anchor, facilities: [] as Facility[], includePrevDay: false };
  if (!own) return { ...base, choice: "none" };
  if (own.no_training) return { ...base, choice: "rest" };
  if (own.load === "normal") return { ...base, choice: "light", includePrevDay: rows.some((r) => r.date_to === addDays(anchor, -1)) };
  if (own.load === "high") return { ...base, choice: "heavy" };
  if (own.away === true) return { ...base, choice: "away", facilities: (own.available_facilities ?? []).filter(isFacility) };
  if (own.away === false) return { ...base, choice: "home" };
  return { ...base, choice: "none" };
}

/**
 * Ajustes de la semana para el motor, en el orden en que deben aplicarse (gana el último):
 * primero lo derivado de otro día (la víspera), después lo elegido directamente para cada día.
 * Dentro de cada grupo se respeta el orden de entrada (por fecha de creación).
 */
export function toEngineOverrides(rows: StoredRow[]): DayOverride[] {
  const derived = rows.filter((r) => r.anchor_date !== null && r.anchor_date !== r.date_to);
  const direct = rows.filter((r) => !(r.anchor_date !== null && r.anchor_date !== r.date_to));
  return [...derived, ...direct].map((r) => ({
    dateFrom: r.date_from,
    dateTo: r.date_to,
    away: r.away,
    facilities: r.available_facilities,
    load: r.load,
    noTraining: r.no_training,
  }));
}

/** Por día de origen: el ajuste elegido. Y por día afectado: de qué otro día viene un ajuste derivado. */
export function adjustmentsOfWeek(rows: StoredRow[]): { byDay: Record<ISODate, DayAdjustment>; derivedFrom: Record<ISODate, ISODate> } {
  const byAnchor = new Map<ISODate, StoredRow[]>();
  for (const r of rows) {
    if (!r.anchor_date) continue;
    byAnchor.set(r.anchor_date, [...(byAnchor.get(r.anchor_date) ?? []), r]);
  }
  const byDay: Record<ISODate, DayAdjustment> = {};
  const derivedFrom: Record<ISODate, ISODate> = {};
  for (const [anchor, list] of byAnchor) {
    const a = fromRows(anchor, list);
    if (a.choice !== "none") byDay[anchor] = a;
    for (const r of list) if (r.date_to !== anchor) derivedFrom[r.date_to] = anchor;
  }
  return { byDay, derivedFrom };
}

export function isFacility(v: unknown): v is Facility {
  return FACILITIES.includes(v as Facility);
}

export function isDayChoice(v: unknown): v is DayChoice {
  return typeof v === "string" && CHOICES.some((c) => c.value === v);
}

/** Texto corto para el día ajustado (lector de pantalla y resumen). */
export function adjustmentLabel(a: DayAdjustment): string {
  if (a.choice === "away" && a.facilities.length > 0) {
    return `Fuera de casa, ${a.facilities.map((f) => FACILITY_LABEL[f].toLowerCase()).join(" y ")}`;
  }
  return CHOICES.find((c) => c.value === a.choice)!.label;
}
