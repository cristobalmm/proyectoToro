import { ROUTINE_MAX_DAYS, withRoutineSlots, type RoutineSession } from "./routine";
import { EXPERIENCES, type Experience } from "./starting";
import type { AvailabilitySlot, SportId } from "./types";

/** Franjas del día que el usuario elige en la configuración. */
export type DayPart = "morning" | "afternoon" | "evening";

export const DAY_PARTS: Record<DayPart, { startTime: string; endTime: string }> = {
  morning: { startTime: "07:00", endTime: "12:00" },
  afternoon: { startTime: "12:00", endTime: "18:00" },
  evening: { startTime: "18:00", endTime: "22:00" },
};

export const PART_ORDER: DayPart[] = ["morning", "afternoon", "evening"];

export const SETUP_LIMITS = {
  targetDaysMin: 1,
  targetDaysMax: 7,
  /** ACSM: 3 a 5 días por semana para mejorar la condición cardiorrespiratoria (F21). */
  acsmDaysMin: 3,
  acsmDaysMax: 5,
  durationMin: 10,
  durationMax: 240,
} as const;

/**
 * Configuración (ADR 0017): tus horarios son opciones; la meta es cuántos días entrenar;
 * el deporte foco (opcional) es donde quieres progresar más.
 */
export interface SetupInput {
  targetDaysPerWeek: number;
  focusSportId: SportId | null;
  sports: { sportId: SportId; typicalDurationMin: number }[];
  /** weekday: 0 = lunes … 6 = domingo */
  availability: { weekday: number; parts: DayPart[] }[];
  /** Cómo parte (ADR 0045). null: aún no responde. Sin el campo, no se pregunta (base sin la migración 0026). */
  experience?: Experience | null;
  /** Tu plan fijo (ADR 0047). null: la app arma la semana. Sin el campo, no se pregunta (base sin la migración 0027). */
  routine?: RoutineSession[] | null;
}

export type SetupIssueCode =
  | "no_experience"
  | "no_sports"
  | "duplicate_sport"
  | "duration_out_of_range"
  | "target_days_out_of_range"
  | "focus_not_in_sports"
  | "no_availability"
  | "invalid_weekday"
  | "duplicate_weekday"
  | "unknown_sport"
  | "target_days_exceed_availability"
  | "no_rest_day"
  | "target_below_acsm"
  | "no_routine"
  | "invalid_routine"
  | "routine_sport_not_chosen"
  | "routine_no_rest"
  | "target_below_routine"
  | "no_recovery_slots";

export interface SetupIssue {
  code: SetupIssueCode;
  field: "experience" | "sports" | "frequency" | "focus" | "availability" | "routine";
  params?: Record<string, number | string>;
}

export interface SetupValidation {
  ok: boolean;
  /** Bloquean el guardado. */
  errors: SetupIssue[];
  /** Información honesta que no bloquea (ADR 0004). */
  warnings: SetupIssue[];
}

/**
 * Valida la configuración inicial. Devuelve códigos (no textos): la UI decide cómo decirlo.
 * Advertencias = honestidad, no bloqueo: el usuario puede elegir una meta difícil, pero se le dice.
 */
export function validateSetup(input: SetupInput, options: { knownSports?: SportId[] } = {}): SetupValidation {
  const errors: SetupIssue[] = [];
  const warnings: SetupIssue[] = [];
  const { targetDaysMin, targetDaysMax, acsmDaysMin, acsmDaysMax, durationMin, durationMax } = SETUP_LIMITS;

  if (input.experience !== undefined && !EXPERIENCES.includes(input.experience as Experience)) {
    errors.push({ code: "no_experience", field: "experience" });
  }

  // Deportes
  if (input.sports.length === 0) errors.push({ code: "no_sports", field: "sports" });
  const seen = new Set<SportId>();
  for (const s of input.sports) {
    if (seen.has(s.sportId)) errors.push({ code: "duplicate_sport", field: "sports", params: { sportId: s.sportId } });
    seen.add(s.sportId);
    if (options.knownSports && !options.knownSports.includes(s.sportId)) {
      errors.push({ code: "unknown_sport", field: "sports", params: { sportId: s.sportId } });
    }
    if (!Number.isInteger(s.typicalDurationMin) || s.typicalDurationMin < durationMin || s.typicalDurationMin > durationMax) {
      errors.push({ code: "duration_out_of_range", field: "sports", params: { sportId: s.sportId, min: durationMin, max: durationMax } });
    }
  }

  // Frecuencia: cuántos días a la semana
  const target = input.targetDaysPerWeek;
  const targetValid = Number.isInteger(target) && target >= targetDaysMin && target <= targetDaysMax;
  if (!targetValid) {
    errors.push({ code: "target_days_out_of_range", field: "frequency", params: { min: targetDaysMin, max: targetDaysMax } });
  }

  // Deporte foco: opcional, pero si viene tiene que ser uno de los elegidos
  if (input.focusSportId !== null && !input.sports.some((s) => s.sportId === input.focusSportId)) {
    errors.push({ code: "focus_not_in_sports", field: "focus", params: { sportId: String(input.focusSportId) } });
  }

  const isValidDay = (w: number) => Number.isInteger(w) && w >= 0 && w <= 6;

  // Plan fijo (ADR 0047)
  const routine = input.routine ?? null;
  const fixedDays = new Set((routine ?? []).map((r) => r.weekday));
  if (routine) {
    if (routine.length === 0) errors.push({ code: "no_routine", field: "routine" });
    if (routine.some((r) => !isValidDay(r.weekday) || !PART_ORDER.includes(r.part)) || fixedDays.size !== routine.length) {
      errors.push({ code: "invalid_routine", field: "routine" });
    }
    if (routine.some((r) => !seen.has(r.sportId))) errors.push({ code: "routine_sport_not_chosen", field: "routine" });
    if (fixedDays.size > ROUTINE_MAX_DAYS) errors.push({ code: "routine_no_rest", field: "routine" });
    if (targetValid && target < fixedDays.size) {
      errors.push({ code: "target_below_routine", field: "frequency", params: { days: fixedDays.size } });
    }
  }

  // Disponibilidad: las franjas de tu plan fijo también son horarios tuyos.
  if (input.availability.some((d) => !isValidDay(d.weekday))) {
    errors.push({ code: "invalid_weekday", field: "availability" });
  }
  const weekdays = input.availability.map((d) => d.weekday);
  if (new Set(weekdays).size !== weekdays.length) {
    errors.push({ code: "duplicate_weekday", field: "availability" });
  }
  const openDays = new Set(
    withRoutineSlots(input.availability, routine ?? []).filter((d) => isValidDay(d.weekday) && d.parts.length > 0).map((d) => d.weekday),
  );
  const availableDays = openDays.size;
  if (availableDays === 0) errors.push({ code: "no_availability", field: "availability" });

  // Sin otros días con horario, una sesión fija que falles no tiene dónde ir.
  if (fixedDays.size > 0 && [...openDays].every((d) => fixedDays.has(d))) {
    warnings.push({ code: "no_recovery_slots", field: "availability" });
  }

  // Advertencias honestas (no bloquean): solo con una frecuencia válida
  if (targetValid) {
    if (availableDays > 0 && target > availableDays) {
      warnings.push({ code: "target_days_exceed_availability", field: "frequency", params: { days: availableDays, target } });
    }
    // El plan deja siempre un día de descanso (ADR 0017): con 7, se planifican 6.
    if (target === targetDaysMax) warnings.push({ code: "no_rest_day", field: "frequency" });
    if (target < acsmDaysMin) {
      warnings.push({ code: "target_below_acsm", field: "frequency", params: { min: acsmDaysMin, max: acsmDaysMax } });
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** Convierte las franjas elegidas en horarios concretos para la tabla `availability`. */
export function toAvailabilitySlots(availability: SetupInput["availability"]): AvailabilitySlot[] {
  return [...availability]
    .sort((a, b) => a.weekday - b.weekday)
    .flatMap((d) =>
      PART_ORDER.filter((p) => d.parts.includes(p)).map((p) => ({ weekday: d.weekday, ...DAY_PARTS[p] })),
    );
}

/**
 * Inverso de toAvailabilitySlots: convierte filas de la base (startTime "HH:MM" o "HH:MM:SS")
 * en franjas. Horarios que no calzan con una franja conocida se ignoran.
 */
export function fromAvailabilitySlots(rows: { weekday: number; startTime: string }[]): SetupInput["availability"] {
  const byDay = new Map<number, Set<DayPart>>();
  for (const r of rows) {
    const part = PART_ORDER.find((p) => r.startTime.slice(0, 5) === DAY_PARTS[p].startTime);
    if (!part) continue;
    byDay.set(r.weekday, (byDay.get(r.weekday) ?? new Set()).add(part));
  }
  return [...byDay]
    .sort(([a], [b]) => a - b)
    .map(([weekday, parts]) => ({ weekday, parts: PART_ORDER.filter((p) => parts.has(p)) }));
}
