// Gimnasio (ADR 0019, paso 4): filas de ejercicios, volumen, mejor peso y catálogo con fuentes. Puro.
import { routeKey } from "./routes";
import type { ISODate } from "./types";

export const GYM_LIMITS = { MAX_ROWS: 30, MAX_NAME: 60, MAX_SETS: 20, MAX_REPS: 100, MAX_KG: 500, KG_STEP: 0.5 } as const;

/** Una fila: ejercicio · series × repeticiones · kg. `kg: null` = peso corporal (no suma volumen). */
export interface GymRow {
  exercise: string;
  sets: number;
  reps: number;
  kg: number | null;
}

export interface DatedGymRow extends GymRow {
  date: ISODate;
}

export type GymExerciseId =
  | "bench_press" | "squat" | "deadlift" | "lat_pulldown" | "seated_row" | "hip_thrust" | "overhead_press" | "biceps_curl"
  | "triceps_extension" | "leg_press" | "lunge" | "pull_up" | "dip" | "lateral_raise" | "crunch";

export interface GymExercise {
  id: GymExerciseId;
  name: string;
  /** Solo los ejercicios con fuente (secciones 6.2 y 8.3 de la investigación) dicen qué trabajan. */
  worked?: { muscles: string[]; source: string };
}


function deepFreeze<T>(x: T): T {
  if (x && typeof x === "object") {
    for (const v of Object.values(x)) deepFreeze(v);
    Object.freeze(x);
  }
  return x;
}

/** Nombre tal como se guarda: espacios colapsados y sin bordes (igual que la migración 0021 y el nombre del cerro). */
export function cleanGymName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Lista común (decisión del dueño, 11 dic 2026): los 6 primeros con fuente desde el ADR 0019; el resto, desde el 0039. */
export const GYM_EXERCISES: readonly GymExercise[] = deepFreeze<GymExercise[]>([
  { id: "bench_press", name: "Press de banca", worked: { muscles: ["pectoral mayor", "tríceps", "deltoides anterior"], source: "F39" } },
  { id: "squat", name: "Sentadilla", worked: { muscles: ["cuádriceps (sobre todo vasto medial)"], source: "F40" } },
  {
    id: "deadlift",
    name: "Peso muerto",
    // La fuente: erectores y cuádriceps trabajan más que glúteo e isquiotibiales.
    worked: { muscles: ["erectores espinales", "cuádriceps", "glúteo mayor e isquiotibiales (en menor medida)"], source: "F41" },
  },
  { id: "lat_pulldown", name: "Jalón al pecho", worked: { muscles: ["dorsal ancho", "bíceps", "trapecio medio y romboides"], source: "F42" } },
  {
    id: "seated_row",
    name: "Remo sentado",
    worked: { muscles: ["dorsal ancho", "bíceps", "trapecio medio y romboides (más que en el jalón)"], source: "F42" },
  },
  { id: "hip_thrust", name: "Hip thrust", worked: { muscles: ["glúteo mayor", "isquiotibiales"], source: "F43" } },
  { id: "overhead_press", name: "Press militar", worked: { muscles: ["deltoides anterior y medio"], source: "F58" } },
  { id: "biceps_curl", name: "Curl de bíceps", worked: { muscles: ["bíceps", "braquiorradial"], source: "F61" } },
  { id: "triceps_extension", name: "Extensión de tríceps", worked: { muscles: ["tríceps"], source: "F60" } },
  { id: "leg_press", name: "Prensa de piernas", worked: { muscles: ["vasto medial y lateral", "recto femoral"], source: "F62" } },
  { id: "lunge", name: "Zancadas", worked: { muscles: ["glúteo mayor"], source: "F63" } },
  { id: "pull_up", name: "Dominadas", worked: { muscles: ["dorsal ancho", "bíceps"], source: "F59" } },
  { id: "dip", name: "Fondos", worked: { muscles: ["tríceps"], source: "F60" } },
  { id: "lateral_raise", name: "Elevaciones laterales", worked: { muscles: ["deltoides medio y anterior"], source: "F58" } },
  { id: "crunch", name: "Abdominales", worked: { muscles: ["recto abdominal (con activación baja)"], source: "F64" } },
]);

const catalogByKey = new Map(GYM_EXERCISES.map((e) => [routeKey(e.name), e]));

export type GymIssue =
  | { row: number; code: "name_empty" | "name_too_long" | "sets_range" | "reps_range" | "kg_range" | "kg_step" }
  | { row: -1; code: "too_many_rows" };

const intIn = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;

/**
 * Problemas de las filas, en orden (nombre, series, repeticiones, kg). La base valida lo mismo (migración 0021).
 * 0 filas es válido: una sesión de gimnasio puede registrarse solo con su duración.
 */
export function validateGymRows(rows: GymRow[]): GymIssue[] {
  const issues: GymIssue[] = [];
  if (rows.length > GYM_LIMITS.MAX_ROWS) issues.push({ row: -1, code: "too_many_rows" });
  rows.forEach((r, row) => {
    const name = cleanGymName(r.exercise);
    if (name === "") issues.push({ row, code: "name_empty" });
    else if ([...name].length > GYM_LIMITS.MAX_NAME) issues.push({ row, code: "name_too_long" });
    if (!intIn(r.sets, GYM_LIMITS.MAX_SETS)) issues.push({ row, code: "sets_range" });
    if (!intIn(r.reps, GYM_LIMITS.MAX_REPS)) issues.push({ row, code: "reps_range" });
    if (r.kg !== null) {
      if (!Number.isFinite(r.kg) || r.kg <= 0 || r.kg > GYM_LIMITS.MAX_KG) issues.push({ row, code: "kg_range" });
      else if (!Number.isInteger(r.kg / GYM_LIMITS.KG_STEP)) issues.push({ row, code: "kg_step" });
    }
  });
  return issues;
}

/** kg que cuenta: null o inválido no suma (no se inventa un peso). */
const countedKg = (kg: number | null): number | null => (kg !== null && Number.isFinite(kg) && kg > 0 ? kg : null);

/** Volumen de una fila: series × repeticiones × kg. Es carga de entrenamiento, no fuerza (sección 6.3). */
export function gymRowVolume(row: GymRow): number {
  const kg = countedKg(row.kg);
  return kg === null ? 0 : row.sets * row.reps * kg;
}

export function gymVolume(rows: GymRow[]): number {
  return rows.reduce((sum, r) => sum + gymRowVolume(r), 0);
}

/**
 * Mejor peso por ejercicio; en un empate cuenta la primera vez que lo lograste.
 * Las filas deben venir en orden (fecha, posición): con la misma fecha, el nombre escrito después es el que vale.
 */
export function bestWeights(rows: DatedGymRow[]): { key: string; exercise: string; kg: number; date: ISODate }[] {
  const best = new Map<string, { kg: number; date: ISODate }>();
  const latestName = new Map<string, { name: string; date: ISODate }>();
  for (const r of rows) {
    const key = routeKey(r.exercise);
    if (key === "") continue;
    const name = cleanGymName(r.exercise);
    const seen = latestName.get(key);
    if (!seen || r.date >= seen.date) latestName.set(key, { name, date: r.date });
    const kg = countedKg(r.kg);
    if (kg === null) continue;
    const b = best.get(key);
    if (!b || kg > b.kg || (kg === b.kg && r.date < b.date)) best.set(key, { kg, date: r.date });
  }
  return [...best]
    .map(([key, b]) => ({ key, exercise: catalogByKey.get(key)?.name ?? latestName.get(key)!.name, kg: b.kg, date: b.date }))
    .sort((a, b) => b.kg - a.kg || a.exercise.localeCompare(b.exercise, "es"));
}

/**
 * Para escribir el ejercicio: primero los que escribiste tú (más recientes primero), después la lista común en su orden.
 * Mismo orden de entrada que `bestWeights`: con la misma fecha, vale el nombre escrito después.
 */
export function exerciseSuggestions(past: { date: ISODate; exercise: string }[]): string[] {
  const own = new Map<string, { name: string; date: ISODate }>();
  for (const p of past) {
    const key = routeKey(p.exercise);
    if (key === "" || catalogByKey.has(key)) continue;
    const seen = own.get(key);
    if (!seen || p.date >= seen.date) own.set(key, { name: cleanGymName(p.exercise), date: p.date });
  }
  const mine = [...own.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).map((x) => x.name);
  return [...mine, ...GYM_EXERCISES.map((e) => e.name)];
}

/** Qué trabaja un ejercicio, solo si está en la lista con fuente. */
export function exerciseWorked(name: string): GymExercise["worked"] | null {
  return catalogByKey.get(routeKey(name))?.worked ?? null;
}

/** Id del ejercicio en la lista común (sin distinguir mayúsculas ni tildes); null si lo escribiste tú. */
export function exerciseId(name: string): GymExerciseId | null {
  return catalogByKey.get(routeKey(name))?.id ?? null;
}
