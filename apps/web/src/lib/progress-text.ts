import type { ProgressOverview } from "@coach/core";

/**
 * Resumen honesto del encabezado de Progreso (ADR 0004).
 * Solo describe datos (sin diagnósticos que no se pueden deducir) y aclara su alcance: la ventana de semanas.
 */
export function progressHeadline(s: ProgressOverview, windowWeeks: number): string {
  if (s.completedWeeks === 0) {
    return s.hasHistory
      ? `No registras sesiones en las últimas ${windowWeeks} semanas. Tus marcas siguen ahí: la próxima sesión vuelve a sumar.`
      : "Todavía no terminas tu primera semana registrando. Tu progreso aparece aquí a medida que marcas sesiones.";
  }
  const weeks = s.completedWeeks === 1 ? "tu última semana" : `las últimas ${s.completedWeeks} semanas`;
  const parts: string[] = [];
  parts.push(
    s.metCount === 0
      ? `En ${weeks} aún no cumples la meta. Promedias ${s.avgMinutes} minutos semanales.`
      : `En ${weeks} cumpliste la meta ${s.metCount === 1 ? "1 vez" : `${s.metCount} veces`}, con un promedio de ${s.avgMinutes} minutos semanales.`,
  );
  if (s.trend === "up") parts.push("En promedio, tus semanas recientes tienen más minutos que las anteriores.");
  if (s.trend === "down") parts.push("Siendo directo: en promedio, tus semanas recientes tienen menos minutos que las anteriores.");
  if (s.trend === "flat") parts.push("En promedio te mantienes estable.");
  if (s.completedWeeks >= 2 && s.metCount > 0 && s.metCount / s.completedWeeks < 0.5) parts.push("Cumpliste menos de la mitad de esas semanas.");
  return parts.join(" ");
}
