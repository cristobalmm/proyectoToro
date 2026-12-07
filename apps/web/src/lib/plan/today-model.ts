import type { DayAdjustment } from "./day-adjust";
import {
  datesOfWeek,
  dominantSport,
  weekMinutes,
  weekOutlook,
  type PlannedSession,
  type SessionLog,
} from "@coach/core";
import { themeFor, type SportTheme } from "@/lib/sport-theme";
import { weekdayNameEs } from "./dates";

export type DayStatus = "done" | "missed" | "planned" | "rest";
export type DayView = {
  date: string;
  letter: string;
  status: DayStatus;
  isToday: boolean;
  /** Se puede ajustar (hoy o después, dentro de la semana). */
  editable: boolean;
  /** Ajuste del usuario para ese día, si hay. */
  adjustment?: DayAdjustment;
  /** Si ese día tiene un ajuste derivado de otro (la víspera de "Carga normal"), el día de origen. */
  derivedFrom?: string;
};
export type LoggedDetails = { durationMin: number; distanceM?: number | null; intensity?: PlannedSession["intensity"] | null };

export type SessionView = {
  id: string;
  sportId: string;
  sportName: string;
  title: string;
  durationMin: number;
  /** Lo que se registró al marcarla hecha (tiempo real, distancia, intensidad). */
  logged?: LoggedDetails;
  intensity: PlannedSession["intensity"];
  status: PlannedSession["status"];
};
export type TodayModel = {
  theme: SportTheme;
  minutes: number;
  goal: number;
  days: DayView[];
  /** Sesiones pendientes de días posteriores a hoy (para la proyección honesta). */
  futurePending: { count: number; minutes: number };
  hasPlan: boolean;
  todaySessions: SessionView[];
  next: { when: string; title: string } | null;
};
export type PlanSessionRow = PlannedSession & { id: string };

const LETTERS = ["L", "M", "M", "J", "V", "S", "D"];

/**
 * Convierte plan + registros en lo que muestra la pantalla Hoy.
 * Los textos honestos salen de weekOutlook (core): nunca se inventa progreso.
 */
export function buildTodayModel(input: {
  weekStart: string;
  today: string;
  goal: number;
  sessions: PlanSessionRow[];
  logs: SessionLog[];
  sportNames: Record<string, string>;
  adjustments?: Record<string, DayAdjustment>;
  derivedFrom?: Record<string, string>;
  /** Registro por toque de cada sesión planificada (id de sesión → detalles). */
  loggedBySession?: Record<string, LoggedDetails>;
}): TodayModel {
  const { weekStart, today, goal, sessions, logs, sportNames } = input;
  const adjustments = input.adjustments ?? {};
  const minutes = weekMinutes(logs, weekStart, today);
  const name = (id: string) => sportNames[id] ?? id;

  const days: DayView[] = datesOfWeek(weekStart).map((date, i) => {
    const daySessions = sessions.filter((s) => s.date === date);
    let status: DayStatus = "rest";
    if (daySessions.some((s) => s.status === "done")) status = "done";
    else if (daySessions.some((s) => s.status === "skipped" || (s.status === "pending" && s.date < today))) status = "missed";
    else if (daySessions.some((s) => s.status === "pending")) status = "planned";
    return { date, letter: LETTERS[i]!, status, isToday: date === today, editable: date >= today, adjustment: adjustments[date], derivedFrom: input.derivedFrom?.[date] };
  });

  // Tema: el deporte con más minutos registrados; sin registros, el con más minutos planificados.
  const plannedAsLogs: SessionLog[] = sessions.map((s) => ({ date: s.date, sportId: s.sportId, durationMin: s.durationMin, source: "manual" }));
  const theme = themeFor(dominantSport(logs, weekStart) ?? dominantSport(plannedAsLogs, weekStart));

  const future = sessions.filter((s) => s.status === "pending" && s.date > today);
  const futurePending = { count: future.length, minutes: future.reduce((s, x) => s + x.durationMin, 0) };

  const todaySessions = sessions
    .filter((s) => s.date === today && (s.status === "pending" || s.status === "done" || s.status === "skipped"))
    .map((s) => ({
      id: s.id,
      sportId: s.sportId,
      sportName: name(s.sportId),
      title: `${name(s.sportId)}, ${s.durationMin} min`,
      durationMin: s.durationMin,
      intensity: s.intensity,
      status: s.status,
      logged: s.status === "done" ? input.loggedBySession?.[s.id] : undefined,
    }));

  const nextSession = sessions.find((s) => s.status === "pending" && s.date > today);
  const next = nextSession
    ? { when: weekdayNameEs(nextSession.date), title: `${name(nextSession.sportId)}, ${nextSession.durationMin} min` }
    : null;

  return { theme, minutes, goal, days, futurePending, hasPlan: sessions.length > 0, todaySessions, next };
}

/**
 * Texto honesto de la semana, calculado desde el MISMO estado que se muestra
 * (así coincide con el número incluso durante la actualización optimista).
 */
export function honestText(m: TodayModel): string {
  const todayPending = m.todaySessions.filter((s) => s.status === "pending");
  const remaining = [...todayPending.map((s) => s.durationMin), ...(m.futurePending.count ? [m.futurePending.minutes] : [])];
  const count = todayPending.length + m.futurePending.count;
  const fakeSessions = remaining.map((durationMin) => ({ date: "", sportId: "", durationMin, intensity: "moderate" as const, status: "pending" as const }));
  const outlook = weekOutlook(m.goal, m.minutes, fakeSessions);

  if (!m.hasPlan && m.minutes === 0) return "Esta semana no hay sesiones planificadas en tus horarios. Revisa tus horarios en Ajustes.";
  if (m.minutes >= m.goal) return `Cumpliste tu meta: ${m.minutes} de ${m.goal} minutos.`;
  if (count === 0) return `Vas en ${m.minutes} de ${m.goal} y no quedan sesiones esta semana: te faltaron ${m.goal - m.minutes} minutos.`;
  if (outlook.reachable) {
    return `Vas en ${m.minutes} de ${m.goal}. Si cumples ${count === 1 ? "la sesión que queda" : `las ${count} sesiones que quedan`} (${outlook.plannedRemaining} min), llegas a ${outlook.projected}.`;
  }
  return `Vas en ${m.minutes} de ${m.goal}. Aunque cumplas todo lo que queda, llegas a ${outlook.projected}: esta semana te faltarían ${outlook.missing} minutos.`;
}
