// Qué grupos musculares carga cada deporte y ejercicio (ADR 0039, investigación §8). Puro: sin I/O.
// Es una clasificación propia hecha sobre los estudios citados: describe el deporte, no mide tu sesión.
import { exerciseId, type GymExerciseId, type GymRow } from "./gym";
import { isValidLog } from "./metrics";
import type { ISODate, SessionLog, SportId } from "./types";

export const MUSCLE_GROUPS = ["chest", "back", "shoulders", "arms", "core", "glutes", "quads", "hamstrings", "calves"] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export interface MuscleLoad {
  /** Lo que los estudios miden como motor del gesto. */
  main: MuscleGroup[];
  /** Participa, con menos carga o menos evidencia: nunca se presenta como trabajo principal. */
  support: MuscleGroup[];
}

export interface SportMuscles extends MuscleLoad {
  cardio: boolean;
  sources: string[];
}

/** Gimnasio y peso corporal no están: dependen de los ejercicios. */
export const SPORT_MUSCLES: Partial<Record<SportId, SportMuscles>> = {
  swimming: {
    main: ["chest", "back", "shoulders", "arms"],
    support: ["core", "quads", "hamstrings", "calves"],
    cardio: true,
    sources: ["F3", "F4", "F50", "F51"],
  },
  tennis: {
    main: ["shoulders", "core", "quads", "calves"],
    support: ["arms", "hamstrings"],
    cardio: true,
    sources: ["F6", "F7", "F8", "F9", "F52", "F53"],
  },
  football: { main: ["glutes", "quads", "hamstrings", "calves"], support: [], cardio: true, sources: ["F34", "F35", "F75"] },
  hiking: { main: ["glutes", "quads", "calves"], support: [], cardio: true, sources: ["F36", "F37", "F56"] },
  running: { main: ["glutes", "quads", "hamstrings", "calves"], support: ["core"], cardio: true, sources: ["F38", "F54"] },
};

/** Grupos de cada ejercicio de la lista común (investigación §6.2 y §8.3). */
export const EXERCISE_MUSCLES: Record<GymExerciseId, MuscleLoad> = {
  bench_press: { main: ["chest", "arms"], support: ["shoulders"] },
  squat: { main: ["quads"], support: ["glutes"] },
  deadlift: { main: ["back", "quads"], support: ["glutes", "hamstrings"] },
  lat_pulldown: { main: ["back"], support: ["arms"] },
  seated_row: { main: ["back"], support: ["arms"] },
  hip_thrust: { main: ["glutes"], support: ["hamstrings"] },
  overhead_press: { main: ["shoulders"], support: [] },
  biceps_curl: { main: ["arms"], support: [] },
  triceps_extension: { main: ["arms"], support: [] },
  leg_press: { main: ["quads"], support: [] },
  lunge: { main: ["glutes"], support: [] },
  pull_up: { main: ["back"], support: ["arms"] },
  dip: { main: ["arms"], support: [] },
  lateral_raise: { main: ["shoulders"], support: [] },
  crunch: { main: ["core"], support: [] },
};

/** Une cargas: un grupo principal en alguna no se repite como apoyo. En el orden de MUSCLE_GROUPS. */
export function mergeLoads(loads: MuscleLoad[]): MuscleLoad {
  const main = new Set(loads.flatMap((l) => l.main));
  const support = new Set(loads.flatMap((l) => l.support));
  return {
    main: MUSCLE_GROUPS.filter((g) => main.has(g)),
    support: MUSCLE_GROUPS.filter((g) => support.has(g) && !main.has(g)),
  };
}

export interface SessionMuscles extends MuscleLoad {
  /** Hay trabajo que no sabemos a qué músculos fue (sin ejercicios anotados, o alguno sin fuente). */
  unknown: boolean;
}

/** Qué cargó una sesión registrada. En el gimnasio, solo lo que dicen los ejercicios anotados. */
export function sessionMuscles(sportId: SportId, rows: GymRow[] = []): SessionMuscles {
  if (sportId !== "gym") {
    const sport = Object.hasOwn(SPORT_MUSCLES, sportId) ? SPORT_MUSCLES[sportId] : undefined;
    return sport ? { ...mergeLoads([sport]), unknown: false } : { main: [], support: [], unknown: true };
  }
  const ids = rows.map((r) => exerciseId(r.exercise));
  const known = ids.filter((id): id is GymExerciseId => id !== null);
  return { ...mergeLoads(known.map((id) => EXERCISE_MUSCLES[id])), unknown: rows.length === 0 || known.length < ids.length };
}

/**
 * Lo que cargó un deporte en un día. `logs`: cuántos registros válidos tuvo ese día; los ejercicios vienen aparte (una
 * entrada por registro), así que si faltan entradas, hubo gimnasio sin anotar y no se sabe todo.
 */
export function daySportMuscles(sportId: SportId, date: ISODate, logs: number, gym: { date: ISODate; rows: GymRow[] }[]): SessionMuscles & { rows: GymRow[] } {
  const noted = sportId === "gym" ? gym.filter((g) => g.date === date && g.rows.length > 0) : [];
  const rows = noted.flatMap((g) => g.rows);
  const m = sessionMuscles(sportId, rows);
  return { ...m, unknown: m.unknown || (sportId === "gym" && noted.length < logs), rows };
}

export interface MuscleHistory {
  /** Última fecha en que cada grupo fue principal, dentro del rango. */
  lastMain: Partial<Record<MuscleGroup, ISODate>>;
  /** Alguna sesión del rango no dice qué músculos trabajó. */
  hasUnknown: boolean;
}

/** Grupos principales trabajados en `[from, to]` (ambos incluidos), desde los registros válidos. */
export function muscleHistory(logs: SessionLog[], gym: { date: ISODate; rows: GymRow[] }[], from: ISODate, to: ISODate): MuscleHistory {
  const lastMain: MuscleHistory["lastMain"] = {};
  let hasUnknown = false;
  const inRange = logs.filter((l) => isValidLog(l) && l.date >= from && l.date <= to);
  for (const l of inRange) {
    const m = daySportMuscles(l.sportId, l.date, inRange.filter((x) => x.date === l.date && x.sportId === l.sportId).length, gym);
    hasUnknown ||= m.unknown;
    for (const g of m.main) if (!lastMain[g] || lastMain[g]! < l.date) lastMain[g] = l.date;
  }
  return { lastMain, hasUnknown };
}

/** Grupos que se repiten entre dos cargas (para no cargar lo mismo en días seguidos). */
export function overlapOf(a: MuscleGroup[], b: MuscleGroup[]): number {
  return a.filter((g) => b.includes(g)).length;
}

/**
 * Grupos principales de cada día con registros válidos en `[from, to]` (ambos incluidos). Un día del que no sabemos qué
 * trabajó (gimnasio sin ejercicios, peso corporal) queda con lo que sí se sabe, o vacío.
 */
export function musclesByDate(logs: SessionLog[], gym: { date: ISODate; rows: GymRow[] }[], from: ISODate, to: ISODate): Record<ISODate, MuscleGroup[]> {
  const loads: Record<ISODate, MuscleLoad[]> = {};
  for (const l of logs) {
    if (!isValidLog(l) || l.date < from || l.date > to) continue;
    (loads[l.date] ??= []).push(daySportMuscles(l.sportId, l.date, 1, gym));
  }
  return Object.fromEntries(Object.entries(loads).map(([d, day]) => [d, mergeLoads(day).main]));
}
