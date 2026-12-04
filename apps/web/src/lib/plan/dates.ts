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
