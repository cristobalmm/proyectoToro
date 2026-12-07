/** "72,5 kg" con coma decimal (español de Chile). */
export function formatKg(kg: number): string {
  return `${kg.toLocaleString("es-CL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;
}

/** "7 de diciembre de 2026" a partir de YYYY-MM-DD, sin depender de la zona del servidor. */
export function longDateOf(iso: string): string {
  return new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}
