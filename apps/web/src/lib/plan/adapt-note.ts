import type { AdaptReason } from "@coach/core";

/**
 * Primera oración de la explicación de una adaptación diaria (ADR 0017 §4). Hoy la muestra tal cual (planNoteOf):
 * por eso termina en punto y no tiene otro ". " adentro (lo verifica adapt-note.test.ts).
 * - Si el plan desde hoy quedó igual, se dice que se revisó, no que se reacomodó.
 */
export function adaptNote(reasons: AdaptReason[], unchanged: boolean): string | null {
  const missed = reasons.includes("missed");
  const extra = reasons.includes("extra_day");
  if (!missed && !extra) return null;
  const why =
    missed && extra
      ? "faltaste a una sesión y entrenaste un día fuera del plan"
      : missed
        ? "faltaste a una sesión"
        : "entrenaste un día fuera del plan";
  return unchanged
    ? `Revisé tu semana porque ${why}; el resto del plan se mantiene.`
    : `Reacomodé lo que queda de la semana porque ${why}.`;
}
