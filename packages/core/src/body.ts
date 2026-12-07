import { addDays, isIsoDate } from "./dates";
import type { ISODate } from "./types";

/**
 * Estatura, peso y recordatorio de pesaje (ADR 0016). Puro: sin I/O.
 * Los rangos son los mismos que los `check` de la migración 0013, para que la app
 * muestre un mensaje claro antes de que la base de datos rechace el dato.
 */

export const HEIGHT_MIN_CM = 100;
export const HEIGHT_MAX_CM = 250;
export const WEIGHT_MIN_KG = 25;
export const WEIGHT_MAX_KG = 300;
/** Cada cuánto se sugiere pesarse: cada 4 semanas (decisión del dueño). */
export const WEIGH_INTERVAL_DAYS = 28;
/** Hasta cuánto atrás se puede registrar un peso olvidado. */
export const MAX_WEIGHT_BACKDATE_DAYS = 365;
/** "Ahora no" oculta el recordatorio por una semana. */
export const WEIGH_SNOOZE_DAYS = 7;

export type BodyIssue = { field: "height" | "weight" | "date" | "targetDays"; message: string };
type Parsed<T> = { ok: true; value: T } | { ok: false; issue: BodyIssue };

const fail = (field: BodyIssue["field"], message: string): { ok: false; issue: BodyIssue } => ({
  ok: false,
  issue: { field, message },
});

/** Texto o número → texto sin espacios; cualquier otra cosa → null. */
function asText(raw: unknown): string | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? String(raw) : null;
  if (typeof raw === "string") return raw.trim();
  return null;
}

/** Estatura en cm enteros. Es opcional: vacío significa "sin estatura". */
export function parseHeight(raw: unknown): Parsed<number | null> {
  const text = raw == null ? "" : asText(raw);
  if (text === "") return { ok: true, value: null };
  const msg = `Escribe tu estatura en centímetros, entre ${HEIGHT_MIN_CM} y ${HEIGHT_MAX_CM} (por ejemplo, 175).`;
  if (text === null || !/^\d+$/.test(text)) return fail("height", msg);
  const cm = Number(text);
  if (cm < HEIGHT_MIN_CM || cm > HEIGHT_MAX_CM) return fail("height", msg);
  return { ok: true, value: cm };
}

/** Peso en kg con un decimal; acepta coma o punto ("72,5"). */
export function parseWeight(raw: unknown): Parsed<number> {
  const text = asText(raw);
  const msg = `Escribe tu peso en kilos, entre ${WEIGHT_MIN_KG} y ${WEIGHT_MAX_KG} (por ejemplo, 72,5).`;
  if (!text) return fail("weight", "Escribe tu peso en kilos (por ejemplo, 72,5).");
  const normalized = text.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalized)) return fail("weight", msg);
  const kg = Math.round(Number(normalized) * 10) / 10;
  if (!Number.isFinite(kg) || kg < WEIGHT_MIN_KG || kg > WEIGHT_MAX_KG) return fail("weight", msg);
  return { ok: true, value: kg };
}

/** Fecha del pesaje: real, no futura y como máximo un año atrás. */
export function validateMeasuredOn(date: unknown, today: ISODate): Parsed<ISODate> {
  if (!isIsoDate(date)) return fail("date", "Elige una fecha válida.");
  if (date > today) return fail("date", "La fecha no puede ser futura.");
  if (date < addDays(today, -MAX_WEIGHT_BACKDATE_DAYS)) {
    return fail("date", "Solo puedes registrar pesos del último año.");
  }
  return { ok: true, value: date };
}

/** Meta de días activos por semana: entero entre 1 y 7. */
export function parseTargetDays(raw: unknown): Parsed<number> {
  const text = asText(raw);
  if (!text || !/^[1-7]$/.test(text)) return fail("targetDays", "Elige entre 1 y 7 días por semana.");
  return { ok: true, value: Number(text) };
}

export type WeightEntry = { measuredOn: ISODate; weightKg: number };

/** El pesaje más reciente (la lista puede venir desordenada). */
export function latestWeight<T extends WeightEntry>(weights: T[]): T | null {
  let latest: T | null = null;
  for (const w of weights) if (!latest || w.measuredOn > latest.measuredOn) latest = w;
  return latest;
}

/** Días enteros entre dos fechas ISO (b − a). */
function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export type WeighReminder = { due: false } | { due: true; reason: "first" | "interval"; daysSince: number | null };

/**
 * ¿Toca sugerir pesarse? Solo si está activado, no se pospuso y pasaron 28 días
 * desde el último pesaje (o nunca hubo uno).
 */
export function weighReminder(input: {
  enabled: boolean;
  lastMeasuredOn: ISODate | null;
  today: ISODate;
  snoozedUntil: ISODate | null;
}): WeighReminder {
  const { enabled, lastMeasuredOn, today, snoozedUntil } = input;
  if (!enabled) return { due: false };
  if (isIsoDate(snoozedUntil) && today < snoozedUntil) return { due: false };
  if (lastMeasuredOn === null) return { due: true, reason: "first", daysSince: null };
  const daysSince = daysBetween(lastMeasuredOn, today);
  if (daysSince < WEIGH_INTERVAL_DAYS) return { due: false };
  return { due: true, reason: "interval", daysSince };
}

/** Hasta qué fecha queda oculto el recordatorio tras "Ahora no". */
export function snoozeUntil(today: ISODate): ISODate {
  return addDays(today, WEIGH_SNOOZE_DAYS);
}
