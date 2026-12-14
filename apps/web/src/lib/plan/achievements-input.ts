// Entradas de los logros (ADR 0022), las mismas en Hoy y en Progreso: de filas de session_logs a SessionLog, y qué
// logró cada sesión de esta semana para la tarjeta (3a-2).
import { achievements, achievementsOfLog, type Milestone, type PersonalRecord, type SessionLog } from "@coach/core";

export type LogRow = {
  id: string;
  date: string;
  sport_id: string;
  duration_min: number;
  distance_m: number | string | null;
  elevation_gain_m: number | string | null;
  route_name: string | null;
  source?: string | null;
  planned_session_id?: string | null;
};

/** Columnas que necesitan los logros (y, en Hoy, para saber de qué sesión es cada registro). */
export const ACHIEVEMENT_COLUMNS = "id, date, sport_id, duration_min, distance_m, elevation_gain_m, route_name, source, planned_session_id";

const SOURCES = new Set(["manual", "tap", "chat", "import", "strava", "garmin", "apple_health", "health_connect"]);

export function toFullLog(l: LogRow): SessionLog {
  return {
    id: l.id,
    date: l.date,
    sportId: l.sport_id,
    durationMin: l.duration_min,
    source: (l.source && SOURCES.has(l.source) ? l.source : "manual") as SessionLog["source"],
    ...(l.distance_m !== null ? { distanceM: Number(l.distance_m) } : {}),
    ...(l.elevation_gain_m !== null ? { elevationGainM: Number(l.elevation_gain_m) } : {}),
    ...(l.route_name ? { routeName: l.route_name } : {}),
  };
}

export type LogAchievements = Record<string, { milestones: Milestone[]; records: PersonalRecord[] }>;

/**
 * Qué logró cada sesión del plan de esta semana (registros por toque). Sin historial completo no se destaca nada:
 * los acumulados partirían de cero y se celebraría algo falso.
 */
export function logAchievementsOf(
  rows: LogRow[],
  complete: boolean,
  ctx: { today: string; weekStart: string; targetDays: number; weekTargets: Partial<Record<string, number>> },
): LogAchievements {
  if (!complete) return {};
  const a = achievements({ logs: rows.map(toFullLog), today: ctx.today, targetDays: ctx.targetDays, weekTargets: ctx.weekTargets });
  const out: LogAchievements = {};
  for (const l of rows) {
    if (l.source !== "tap" || !l.planned_session_id || l.date < ctx.weekStart || l.date > ctx.today) continue;
    const x = achievementsOfLog(a, l.id);
    if (x.milestones.length + x.records.length > 0) out[l.planned_session_id] = x;
  }
  return out;
}
