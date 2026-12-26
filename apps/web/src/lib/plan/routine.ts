import { DAY_PARTS, type DayPart, type RoutineSession } from "@coach/core";

const MISSING_TABLE = new Set(["42P01", "PGRST205"]);

/** Filas de `routine_sessions`. null: falta la migración 0027. "error": no se pudieron leer (no es lo mismo que no tener). */
export function routineOf(res: {
  data: { weekday: unknown; sport_id: unknown; part: unknown }[] | null;
  error: { code?: string } | null;
}): RoutineSession[] | null | "error" {
  if (res.error) return MISSING_TABLE.has(res.error.code ?? "") ? null : "error";
  return (res.data ?? [])
    .map((r) => ({ weekday: Number(r.weekday), sportId: String(r.sport_id), part: r.part as DayPart }))
    .filter((r) => Object.hasOwn(DAY_PARTS, r.part))
    .sort((a, b) => a.weekday - b.weekday);
}

/** Días de tu plan fijo; ninguno si no hay o no se pudo leer (solo para mostrar metas, nunca para planificar). */
export const weekdaysOf = (routine: ReturnType<typeof routineOf>): number[] => (Array.isArray(routine) ? routine.map((r) => r.weekday) : []);
