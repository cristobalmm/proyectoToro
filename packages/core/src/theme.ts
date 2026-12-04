import type { ISODate, SessionLog, SportId } from "./types";

/** Suma `days` días a una fecha ISO (YYYY-MM-DD), en UTC para evitar líos de zona horaria. */
function addDays(date: ISODate, days: number): ISODate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Deporte que "manda" en la semana: define el tema visual de la pantalla Hoy (ADR 0007).
 *
 * - Gana el deporte con más minutos entre `weekStart` (lunes) y el domingo.
 * - Empate: gana el registrado más recientemente (fecha; misma fecha → último en la lista).
 * - Sin registros: `null` (la UI usa el tema por defecto).
 */
export function dominantSport(logs: SessionLog[], weekStart: ISODate): SportId | null {
  const weekEnd = addDays(weekStart, 7); // exclusivo

  const totals = new Map<SportId, { minutes: number; lastDate: ISODate; lastIndex: number }>();

  logs.forEach((log, index) => {
    if (log.date < weekStart || log.date >= weekEnd) return;
    const prev = totals.get(log.sportId);
    const isLater = !prev || log.date > prev.lastDate || (log.date === prev.lastDate && index > prev.lastIndex);
    totals.set(log.sportId, {
      minutes: (prev?.minutes ?? 0) + log.durationMin,
      lastDate: isLater ? log.date : prev.lastDate,
      lastIndex: isLater ? index : prev.lastIndex,
    });
  });

  let winner: SportId | null = null;
  let best: { minutes: number; lastDate: ISODate; lastIndex: number } | null = null;

  for (const [sport, t] of totals) {
    const beats =
      !best ||
      t.minutes > best.minutes ||
      (t.minutes === best.minutes &&
        (t.lastDate > best.lastDate || (t.lastDate === best.lastDate && t.lastIndex > best.lastIndex)));
    if (beats) {
      winner = sport;
      best = t;
    }
  }

  return winner;
}
