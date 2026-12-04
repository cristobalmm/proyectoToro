import { icsErrorMessage } from "./input";

export type CalendarStatus = { tone: "ok" | "pending" | "error"; text: string };

/** Estado de un calendario conectado, en palabras (nunca muestra el link). */
export function calendarStatus(
  c: { last_synced_at: string | null; last_error: string | null; fail_count: number },
  now: number,
): CalendarStatus {
  if (c.fail_count > 0 && c.last_error) return { tone: "error", text: icsErrorMessage(c.last_error) };
  if (!c.last_synced_at) return { tone: "pending", text: "Todavía no se ha leído." };
  const min = Math.max(0, Math.round((now - new Date(c.last_synced_at).getTime()) / 60_000));
  const ago =
    min < 1 ? "recién" : min < 60 ? `hace ${min} min` : min < 48 * 60 ? `hace ${Math.round(min / 60)} h` : `hace ${Math.round(min / 1440)} días`;
  return { tone: "ok", text: `Leído ${ago}.` };
}
