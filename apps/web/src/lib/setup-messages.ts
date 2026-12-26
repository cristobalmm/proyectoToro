import type { SetupIssue } from "@coach/core";

/** Textos (español de Chile) para los códigos que devuelve validateSetup(). */
export function setupMessage(issue: SetupIssue): string {
  const p = issue.params ?? {};
  switch (issue.code) {
    case "no_experience":
      return "Cuéntanos cómo partes.";
    case "no_sports":
      return "Elige al menos un deporte.";
    case "duplicate_sport":
      return "Hay un deporte repetido.";
    case "duration_out_of_range":
      return `La duración de cada sesión debe estar entre ${p.min} y ${p.max} minutos.`;
    case "target_days_out_of_range":
      return `Elige entre ${p.min} y ${p.max} días por semana.`;
    case "focus_not_in_sports":
      return "El deporte en que quieres progresar tiene que ser uno de los que marcaste.";
    case "no_availability":
      return "Marca al menos un horario en el que puedas entrenar.";
    case "invalid_weekday":
      return "Hay un día de la semana inválido.";
    case "duplicate_weekday":
      return "Hay un día repetido en tus horarios.";
    case "unknown_sport":
      return "Uno de los deportes elegidos no existe. Recarga la página e inténtalo de nuevo.";
    case "target_days_exceed_availability":
      return `Quieres entrenar ${p.target} días, pero marcaste horarios en ${p.days} ${p.days === 1 ? "día" : "días"}. El plan llegará como máximo a ${p.days}: suma horarios o baja la meta.`;
    case "no_rest_day":
      return "Con 7 días no queda ninguno para recuperarte: el plan siempre deja 1 libre, así que te va a planificar 6.";
    case "target_below_acsm":
      return `Para partir sirve. Para mejorar la condición física, la recomendación general es entrenar entre ${p.min} y ${p.max} días a la semana.`;
  }
}
