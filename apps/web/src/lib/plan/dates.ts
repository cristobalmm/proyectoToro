const DEFAULT_TZ = "America/Santiago";

/** "Hoy" en la zona horaria del usuario, como YYYY-MM-DD. Si la zona no es válida, usa la de Chile. */
export function todayIn(timeZone: string | null | undefined): string {
  const format = (tz: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  try {
    return format(timeZone || DEFAULT_TZ);
  } catch {
    return format(DEFAULT_TZ);
  }
}

/** "Viernes 4 de diciembre" */
export function longDateEs(isoDate: string): string {
  const text = new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${isoDate}T12:00:00Z`),
  );
  return text.charAt(0).toUpperCase() + text.slice(1).replace(",", "");
}

/** "jueves" */
export function weekdayNameEs(isoDate: string): string {
  return new Intl.DateTimeFormat("es-CL", { weekday: "long", timeZone: "UTC" }).format(new Date(`${isoDate}T12:00:00Z`));
}

/** Fecha (YYYY-MM-DD) de un instante en una zona horaria: p. ej., el día en que se creó un plan, en tu hora. */
export function dateIn(timeZone: string | null | undefined, instant: string | Date): string {
  const d = typeof instant === "string" ? new Date(instant) : instant;
  const format = (tz: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  try {
    return format(timeZone || DEFAULT_TZ);
  } catch {
    return format(DEFAULT_TZ);
  }
}

/** Día en que terminaste de armar tu semana, en tu zona horaria (primera semana a medias, ADR 0029). */
export function startedOnOf(p: { setup_completed_at?: string | null; timezone?: string | null }): string | null {
  return p.setup_completed_at ? dateIn(p.timezone, p.setup_completed_at) : null;
}

/** La primera oración de una explicación del plan (la que dice por qué cambió). */
export function planNoteOf(explanation: string | null | undefined): string | null {
  if (!explanation) return null;
  const end = explanation.indexOf(". ");
  return end === -1 ? explanation : explanation.slice(0, end + 1);
}

/** "18:30", desde minutos desde medianoche. */
export function clockEs(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
