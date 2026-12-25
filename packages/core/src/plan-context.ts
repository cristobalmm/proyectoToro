import { addDays, datesOfWeek } from "./dates";
import type { GymRow } from "./gym";
import { isValidLog } from "./metrics";
import { musclesByDate } from "./muscles";
import { MUSCLE_DAYS, recentMaxBySport, type LoggedIntensity, type PlanContextV2 } from "./planner";
import { INTENSITY_RPE, plannedLoad } from "./rules";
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
    examDates?: ISODate[];
    freeMinutes?: Record<ISODate, number>;
  };
  logs: SessionLog[];
  /** Sesiones del plan vigente de la semana anterior (para la exigente del domingo). */
  prevWeekSessions?: PlannedSession[];
  /** Ejercicios de gimnasio anotados en los últimos 7 días, uno por registro. null: no se pudieron leer (ADR 0040). */
  gym?: { date: ISODate; rows: GymRow[] }[] | null;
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

  // Lo que registraste esta semana manda sobre lo planificado (ADR 0036).
  const loggedIntensity: LoggedIntensity = {};
  for (const l of valid) {
    if (!l.intensity || l.date < weekStart || l.date > today) continue;
    const day = (loggedIntensity[l.date] ??= {});
    const before = day[l.sportId];
    if (!before || INTENSITY_RPE[l.intensity] > INTENSITY_RPE[before]) day[l.sportId] = l.intensity;
  }

  // Carga baja desde el lunes hasta el último examen de la semana; después, lo normal (ADR 0038).
  const lastExam = [...(calendar.examDates ?? [])].sort().at(-1);
  const lightDates = lastExam ? datesOfWeek(weekStart).filter((d) => d <= lastExam) : [];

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
      loggedIntensity,
      recentMaxMin: recentMaxBySport(valid, today),
      ...(lightDates.length > 0 ? { lightDates } : {}),
      ...(calendar.freeMinutes ? { freeMinutes: calendar.freeMinutes } : {}),
      // Si los ejercicios no se pudieron leer, el motor no puede decir qué no trabajaste: rota por preferencia.
      ...(input.gym === null ? {} : { musclesByDate: musclesByDate(valid, input.gym ?? [], addDays(today, -MUSCLE_DAYS), today) }),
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
