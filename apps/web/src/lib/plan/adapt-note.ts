import type { AdaptReason } from "@coach/core";
import { weekdayNameEs } from "./dates";

/** "sin marcar" no es "faltaste": si no dijiste nada, la app no lo afirma (ADR 0035). */
const WHY: Record<AdaptReason, string> = {
  missed: "faltaste a una sesión",
  unmarked: "quedó una sesión sin marcar",
  extra_day: "entrenaste un día fuera del plan",
};

/**
 * Primera oración de la explicación de una adaptación diaria (ADR 0017 §4). Hoy la muestra tal cual (planNoteOf):
 * por eso termina en punto y no tiene otro ". " adentro (lo verifica adapt-note.test.ts).
 * - Si el plan desde hoy quedó igual, se dice que se revisó, no que se reacomodó.
 */
export function adaptNote(reasons: AdaptReason[], unchanged: boolean): string | null {
  const list = reasons.map((r) => WHY[r]);
  if (list.length === 0) return null;
  const why = list.length === 1 ? list[0]! : `${list.slice(0, -1).join(", ")} y ${list.at(-1)}`;
  return unchanged
    ? `Revisé tu semana porque ${why}; el resto del plan se mantiene.`
    : `Reacomodé lo que queda de la semana porque ${why}.`;
}

/** Lo que bajó tras registrar una sesión exigente (ADR 0036). Misma forma: una oración, sin otro ". " adentro. */
export function easeNote(dates: string[]): string {
  const days = [...new Set(dates)].sort().map((d) => `el ${weekdayNameEs(d)}`);
  const list = days.length > 1 ? `${days.slice(0, -1).join(", ")} y ${days.at(-1)}` : (days[0] ?? "");
  return `Bajé la intensidad de lo que tenías ${list} porque registraste una sesión exigente.`;
}
