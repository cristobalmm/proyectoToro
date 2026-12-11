import type { LastProgression, ProgressionSuggestion } from "@coach/core";

export type ProgressionView = { title: string; body: string; accept: string; key: string };

/** Textos de la tarjeta de progresión (ADR 0021, P4b). `name` da el nombre del deporte. */
export function progressionView(s: ProgressionSuggestion, name: (sportId: string) => string): ProgressionView {
  const sport = s.sportId ? name(s.sportId).toLocaleLowerCase("es-CL") : "";
  const key = `${s.direction}-${s.change}-${s.sportId ?? ""}-${s.from}-${s.to}`;
  if (s.direction === "down") {
    return s.change === "days"
      ? {
          title: "Las últimas 2 semanas no llegaste a tu meta",
          body: `¿Volvemos de ${s.from} a ${s.to} días por semana? Lo puedes subir de nuevo cuando quieras.`,
          accept: `Volver a ${s.to} días`,
          key,
        }
      : {
          title: "Las últimas 2 semanas no llegaste a tu meta",
          body: `¿Volvemos tus sesiones de ${sport} de ${s.from} a ${s.to} min? Lo puedes subir de nuevo cuando quieras.`,
          accept: `Volver a ${s.to} min`,
          key,
        };
  }
  const title = `Cumpliste ${s.weeks} semanas seguidas`;
  return s.change === "minutes"
    ? {
        title,
        body: `¿Subimos tus sesiones de ${sport} de ${s.from} a ${s.to} min? Subir de a poco es la forma recomendada de progresar, y 5 min no pasa tu tope de seguridad.`,
        accept: `Subir a ${s.to} min`,
        key,
      }
    : {
        title,
        body:
          s.to < 3
            ? `¿Pasamos de ${s.from} a ${s.to} días por semana? Te acerca a los 3 a 5 días que recomiendan las guías de ejercicio (ACSM).`
            : `¿Pasamos de ${s.from} a ${s.to} días por semana? Las guías de ejercicio (ACSM) recomiendan entrenar entre 3 y 5 días por semana.`,
        accept: `Subir a ${s.to} días`,
        key,
      };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Lee `profiles.last_progression` sin confiar en su forma: si algo no calza, se trata como "sin cambio previo". */
export function parseLastProgression(raw: unknown): LastProgression | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.direction !== "up" && r.direction !== "down") return null;
  if (r.change !== "minutes" && r.change !== "days") return null;
  if (!Number.isInteger(r.from) || !Number.isInteger(r.to) || typeof r.at !== "string" || !ISO.test(r.at)) return null;
  if (r.change === "minutes" && typeof r.sportId !== "string") return null;
  return {
    direction: r.direction,
    change: r.change,
    ...(r.change === "minutes" ? { sportId: r.sportId as string } : {}),
    from: r.from as number,
    to: r.to as number,
    at: r.at,
  };
}
