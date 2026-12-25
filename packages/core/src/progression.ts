// Progresión sugerida (ADR 0021, P4b): tras 3 semanas seguidas cumpliendo, sugerir subir de a poco (F21, F24);
// si después de subir fallas 2 semanas, sugerir volver atrás. Siempre una sugerencia que el usuario acepta. Puro.
import { addDays, weekStartOf } from "./dates";
import { isValidLog, weekConsistency, type WeekTargets } from "./metrics";
import { FIXED_DURATION_SPORTS, PLAN_V2, spikeCap } from "./planner";
import { RULES } from "./rules";
import type { ISODate, SessionLog, SportId } from "./types";

export const PROGRESSION = { WEEKS_TO_RAISE: 3, WEEKS_TO_LOWER: 2, MINUTES_STEP: 5, MAX_DAYS: 5, MIN_DAYS: 1, MIN_TYPICAL_MIN: 10, MAX_TYPICAL_MIN: 240 } as const;

export interface LastProgression {
  direction: "up" | "down";
  change: "minutes" | "days";
  sportId?: SportId;
  from: number;
  to: number;
  at: ISODate;
}

export interface ProgressionSuggestion {
  direction: "up" | "down";
  change: "minutes" | "days";
  sportId?: SportId;
  from: number;
  to: number;
  weeks: number;
}

export function progressionSuggestion(input: {
  logs: SessionLog[];
  today: ISODate;
  targetDays: number;
  weekTargets?: WeekTargets;
  focusSportId: SportId | null;
  typicalBySport: Partial<Record<SportId, number>>;
  recentMaxMin?: Partial<Record<SportId, number>>;
  last?: LastProgression | null;
}): ProgressionSuggestion | null {
  const { logs, today, targetDays, weekTargets, focusSportId, typicalBySport, recentMaxMin, last } = input;
  const current = weekStartOf(today);
  const changeWeek = last ? weekStartOf(last.at) : null;
  // Semanas completas (antes de la actual), de la más reciente hacia atrás, solo las posteriores al último cambio.
  const met = (ws: ISODate) => weekConsistency(logs, ws, addDays(ws, 6), weekTargets?.[ws] ?? targetDays).met;
  const weeksBack: ISODate[] = [];
  for (let i = 1; i <= 52; i++) {
    const ws = addDays(current, -7 * i);
    if (changeWeek && ws <= changeWeek) break;
    weeksBack.push(ws);
  }

  // Volver atrás: solo después de una subida, si fallaste las 2 últimas semanas y no cambiaste el valor a mano.
  if (last && last.direction === "up" && weeksBack.length >= PROGRESSION.WEEKS_TO_LOWER) {
    const recent = weeksBack.slice(0, PROGRESSION.WEEKS_TO_LOWER);
    const currentValue = last.change === "days" ? targetDays : last.sportId ? typicalBySport[last.sportId] : undefined;
    if (recent.every((ws) => !met(ws)) && currentValue === last.to) {
      return {
        direction: "down",
        change: last.change,
        ...(last.change === "minutes" && last.sportId ? { sportId: last.sportId } : {}),
        from: last.to,
        to: last.from,
        weeks: PROGRESSION.WEEKS_TO_LOWER,
      };
    }
  }

  // Subir: semanas seguidas cumplidas desde la más reciente.
  let weeks = 0;
  for (const ws of weeksBack) {
    if (!met(ws)) break;
    weeks++;
  }
  if (weeks < PROGRESSION.WEEKS_TO_RAISE) return null;
  // Cumplir no basta: si más de 1 de cada 3 sesiones te resultó exigente, subir sería sumar carga sobre carga (ADR 0036).
  const from = addDays(current, -7 * PROGRESSION.WEEKS_TO_RAISE);
  const recentLogs = logs.filter((l) => isValidLog(l) && l.date >= from && l.date < current);
  if (recentLogs.filter((l) => l.intensity === "hard").length * PLAN_V2.HARD_EVERY > recentLogs.length) return null;

  const minutes = (): ProgressionSuggestion | null => {
    // Un partido dura lo que dura: en tenis y fútbol se progresa sumando días (ADR 0037).
    if (!focusSportId || FIXED_DURATION_SPORTS.includes(focusSportId)) return null;
    const typical = typicalBySport[focusSportId];
    if (typical === undefined) return null;
    // Mismo tope por salto que el planificador, y el rango que acepta user_sports (10–240).
    const cap = Math.min(RULES.maxSessionMinutes, PROGRESSION.MAX_TYPICAL_MIN, spikeCap(recentMaxMin?.[focusSportId], focusSportId));
    const to = typical + PROGRESSION.MINUTES_STEP;
    return to <= cap ? { direction: "up", change: "minutes", sportId: focusSportId, from: typical, to, weeks } : null;
  };
  const days = (): ProgressionSuggestion | null =>
    targetDays < PROGRESSION.MAX_DAYS ? { direction: "up", change: "days", from: targetDays, to: targetDays + 1, weeks } : null;

  const preferDays = last?.direction === "up" && last.change === "minutes";
  return preferDays ? (days() ?? minutes()) : (minutes() ?? days());
}
