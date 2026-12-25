import { addDays } from "./dates";
import { isValidLog } from "./metrics";
import { recentMaxBySport, type PlanContextV2 } from "./planner";
import { plannedLoad } from "./rules";
import type { ISODate, PlannedSession, SessionLog, SportId } from "./types";

/**
 * Arma el contexto del motor v2 a partir de los datos crudos (ADR 0017). Puro: sin I/O.
 * Vive en core (no en la app) porque decide números del plan: tope por sesión, exigente del domingo y días ya entrenados.
 */
export function buildPlanContextV2(input: {
  weekStart: ISODate;
  today: ISODate;
  calendar: {
    availableDates: ISODate[];
    awayDates?: ISODate[];
    noHardDates?: ISODate[];
    placeBoundSports?: SportId[];
    awayAllowedSports?: Record<ISODate, SportId[]>;
  };
  logs: SessionLog[];
  /** Sesiones del plan vigente de la semana anterior (para la exigente del domingo). */
  prevWeekSessions?: PlannedSession[];
}): { context: PlanContextV2; trainedDates: ISODate[] } {
  const { weekStart, today, calendar } = input;
  const valid = input.logs.filter(isValidLog);
  const sunday = addDays(weekStart, -1);

  // Exigente el domingo anterior: manda la intensidad que registraste; la planificada solo cuenta si no la dijiste.
  const said = valid.filter((l) => l.date === sunday && l.intensity);
  const saidFor = (s: PlannedSession) => said.some((l) => l.sportId === s.sportId || l.sportId === s.alt?.sportId);
  const hardSunday =
    said.some((l) => l.intensity === "hard") ||
    (input.prevWeekSessions ?? []).some((s) => s.date === sunday && s.status === "done" && s.intensity === "hard" && !saidFor(s));

  const trainedDates = [...new Set(valid.filter((l) => l.date >= weekStart && l.date <= today).map((l) => l.date))].sort();

  return {
    context: {
      weekStart,
      fromDate: today,
      availableDates: calendar.availableDates,
      awayDates: calendar.awayDates,
      noHardDates: calendar.noHardDates,
      placeBoundSports: calendar.placeBoundSports,
      awayAllowedSports: calendar.awayAllowedSports,
      prevHardDate: hardSunday ? sunday : null,
      recentMaxMin: recentMaxBySport(valid, today),
    },
    trainedDates,
  };
}

/** Carga estimada de la semana: lo hecho más lo pendiente desde hoy (lo faltado y lo omitido no cuentan). */
export function plannedWeekLoad(sessions: PlannedSession[], today: ISODate): number {
  return sessions
    .filter((s) => s.status === "done" || (s.status === "pending" && s.date >= today))
    .reduce((sum, s) => sum + plannedLoad(s), 0);
}
