import type { SetupIssue } from "@coach/core";

/** Textos (español de Chile) para los códigos que devuelve validateSetup(). */
export function setupMessage(issue: SetupIssue): string {
  const p = issue.params ?? {};
  switch (issue.code) {
    case "no_sports":
      return "Elige al menos un deporte.";
    case "duplicate_sport":
      return "Hay un deporte repetido.";
    case "duration_out_of_range":
      return `La duración de cada sesión debe estar entre ${p.min} y ${p.max} minutos.`;
    case "goal_out_of_range":
      return `La meta semanal debe estar entre ${p.min} y ${p.max} minutos.`;
    case "no_availability":
      return "Marca al menos un horario en el que puedas entrenar.";
    case "invalid_weekday":
      return "Hay un día de la semana inválido.";
    case "duplicate_weekday":
      return "Hay un día repetido en tus horarios.";
    case "unknown_sport":
      return "Uno de los deportes elegidos no existe. Recarga la página e inténtalo de nuevo.";
    case "goal_below_who":
      return `Tu meta está bajo los ${p.who} minutos semanales que recomienda la OMS. Sirve para partir, pero con eso vas a mantener más que mejorar.`;
    case "goal_exceeds_capacity":
      return `Con ${p.days} ${p.days === 1 ? "día disponible" : "días disponibles"} y una sesión por día, llegas como máximo a ${p.capacity} de los ${p.goal} minutos. Suma días o baja la meta.`;
  }
}
