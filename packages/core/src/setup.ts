import type { AvailabilitySlot, SportId } from "./types";

/** Franjas del día que el usuario elige en la configuración. */
export type DayPart = "morning" | "afternoon" | "evening";

export const DAY_PARTS: Record<DayPart, { startTime: string; endTime: string }> = {
  morning: { startTime: "07:00", endTime: "12:00" },
  afternoon: { startTime: "12:00", endTime: "18:00" },
  evening: { startTime: "18:00", endTime: "22:00" },
};

const PART_ORDER: DayPart[] = ["morning", "afternoon", "evening"];

export const SETUP_LIMITS = {
  goalMin: 30,
  goalMax: 600,
  durationMin: 10,
  durationMax: 240,
  whoWeeklyMinutes: 150,
} as const;

export interface SetupInput {
  weeklyMinutesGoal: number;
  sports: { sportId: SportId; typicalDurationMin: number }[];
  /** weekday: 0 = lunes … 6 = domingo */
  availability: { weekday: number; parts: DayPart[] }[];
}

export type SetupIssueCode =
  | "no_sports"
  | "duplicate_sport"
  | "duration_out_of_range"
  | "goal_out_of_range"
  | "no_availability"
  | "invalid_weekday"
  | "duplicate_weekday"
  | "unknown_sport"
  | "goal_below_who"
  | "goal_exceeds_capacity";

export interface SetupIssue {
  code: SetupIssueCode;
  field: "sports" | "goal" | "availability";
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
  const { goalMin, goalMax, durationMin, durationMax, whoWeeklyMinutes } = SETUP_LIMITS;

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

  // Meta
  const goal = input.weeklyMinutesGoal;
  const goalValid = Number.isInteger(goal) && goal >= goalMin && goal <= goalMax;
  if (!goalValid) errors.push({ code: "goal_out_of_range", field: "goal", params: { min: goalMin, max: goalMax } });

  // Disponibilidad
  const isValidDay = (w: number) => Number.isInteger(w) && w >= 0 && w <= 6;
  if (input.availability.some((d) => !isValidDay(d.weekday))) {
    errors.push({ code: "invalid_weekday", field: "availability" });
  }
  const weekdays = input.availability.map((d) => d.weekday);
  if (new Set(weekdays).size !== weekdays.length) {
    errors.push({ code: "duplicate_weekday", field: "availability" });
  }
  const availableDays = new Set(
    input.availability.filter((d) => isValidDay(d.weekday) && d.parts.length > 0).map((d) => d.weekday),
  ).size;
  if (availableDays === 0) errors.push({ code: "no_availability", field: "availability" });

  // Advertencias honestas (solo si lo básico es válido)
  if (goalValid && goal < whoWeeklyMinutes) {
    warnings.push({ code: "goal_below_who", field: "goal", params: { who: whoWeeklyMinutes } });
  }
  if (goalValid && availableDays > 0 && input.sports.length > 0) {
    // Mejor caso posible: una sesión por día, de la duración típica más larga.
    // Si ni así se llega a la meta, se avisa: es imposible con estos días.
    const longest = Math.max(...input.sports.map((s) => s.typicalDurationMin));
    const capacity = availableDays * longest;
    if (capacity < goal) {
      warnings.push({ code: "goal_exceeds_capacity", field: "goal", params: { capacity, goal, days: availableDays } });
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
