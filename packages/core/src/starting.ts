// Partir de a poco (ADR 0045): qué cambia para quien recién empieza o vuelve después de mucho tiempo. Puro.
import { addDays } from "./dates";
import { isValidLog } from "./metrics";
import type { ISODate, SessionLog, SportId } from "./types";

export type Experience = "beginner" | "regular";
export const EXPERIENCES: readonly Experience[] = ["beginner", "regular"];

/** Criterio práctico (sin estudio que dé un número): ~2 sesiones por semana durante un mes. */
export const STARTING = { SESSIONS: 8, WEEKS: 3, DAYS: 30, MAX_MIN: 30, HIKING_MIN: 60 } as const;

/** Duran lo que dura el partido (igual que FIXED_DURATION_SPORTS del motor; aquí para no crear un ciclo). */
const FIXED: readonly SportId[] = ["tennis", "football"];

/**
 * ¿Todavía está partiendo? Se termina sola al juntar `SESSIONS` registros en `DAYS` días (y vuelve si los pierde). Con una
 * meta de 1 o 2 días bastan `WEEKS` semanas de esa meta: 8 no cabrían, o cabrían justo.
 */
export function isStarting(experience: Experience | null | undefined, logs: SessionLog[], today: ISODate, targetDays?: number): boolean {
  if (experience !== "beginner") return false;
  const enough = targetDays !== undefined && targetDays >= 1 ? Math.min(STARTING.SESSIONS, STARTING.WEEKS * targetDays) : STARTING.SESSIONS;
  const from = addDays(today, -STARTING.DAYS);
  return logs.filter((l) => isValidLog(l) && l.date >= from && l.date < today).length < enough;
}

/** Duración que se propone al marcar un deporte. */
export function startingDuration(sportId: SportId, defaultMin: number, experience: Experience | null | undefined): number {
  if (experience !== "beginner" || FIXED.includes(sportId)) return defaultMin;
  return Math.min(defaultMin, sportId === "hiking" ? STARTING.HIKING_MIN : STARTING.MAX_MIN);
}
