// Lo que la sesión recién registrada le sumó a tu semana (UX-4, ADR 0031). Solo formato: el caso lo decide core (weekStep).
import type { WeekStep } from "@coach/core";

const weeks = (k: number) => (k === 1 ? "1 semana" : `${k} semanas`);

const SAME_DAY = "Otra sesión del mismo día: suma minutos, no días";

/** Titular del resumen. La cuenta de días va debajo, en el texto honesto de la semana: aquí no se repite. */
export function weekStepTitle(s: WeekStep): string {
  switch (s.kind) {
    case "goal":
      // Con la racha en su tope (52) no se dice que subió.
      if (s.streakAfter <= s.streakBefore) return "Cerraste el aro de esta semana";
      return s.streakBefore === 0 ? "Cerraste el aro: parte tu racha" : `Cerraste el aro: racha de ${weeks(s.streakAfter)}`;
    case "extra":
      return "Un día extra";
    case "same_day":
      return SAME_DAY;
    case "day":
    case "no_goal":
      // Sin meta también puede ser la segunda sesión del día.
      return s.daysAfter > s.daysBefore ? "Un día más" : SAME_DAY;
  }
}

/** Racha para el encabezado de Inicio. Sin racha no se dice nada. */
export const streakLine = (streak: number): string | null => (streak > 0 ? `Racha: ${weeks(streak)}` : null);
