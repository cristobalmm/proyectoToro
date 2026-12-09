// Textos de la tarjeta después de cada sesión (fase 3a-6). El core decide los datos (postSessionCard);
// aquí solo se dicen en español de Chile, sin inventar nada que no esté en la tarjeta.
import type { PostSessionCard } from "@coach/core";

export type CardView = {
  title: string;
  pace: string | null;
  /** null: el deporte no tiene datos de energía (no se dice nada). */
  /** `addWeight`: falta tu peso (la hoja ofrece registrarlo). */
  energy: { text: string; note: string; addWeight: boolean } | null;
  /** Lo que trabaja el deporte según los estudios (no lo que midió tu sesión). */
  worked: { title: string; groups: { label: string; muscles: string[] }[]; caveat: string | null; sources: string } | null;
  progress: string[];
};

const nf = new Intl.NumberFormat("es-CL");
/** Artículo para "Qué trabaja la natación" / "el tenis". */
const ARTICLE: Partial<Record<string, string>> = { swimming: "la", tennis: "el" };

/** 155 → "2:35" (minutos:segundos por 100 m). */
export function formatPace(secPer100m: number): string {
  const s = Math.round(secPer100m);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const BASIS_NOTE = {
  // La investigación lo promete: el ritmo promedio incluye pausas, así que el MET por velocidad queda bajo.
  speed: "Según tu velocidad y tu peso. Tu ritmo promedio incluye las pausas, así que la estimación queda baja.",
  intensity: "Según la intensidad que registraste y tu peso.",
  default: "Con intensidad moderada (no registraste intensidad) y tu peso.",
} as const;

export function cardView(card: PostSessionCard, sportName: string): CardView {
  const sport = sportName.toLocaleLowerCase("es-CL");
  const title = `${sportName}: ${card.durationMin} min${card.distanceM ? `, ${nf.format(card.distanceM)} m` : ""}`;
  const pace = card.paceSecPer100m !== null ? `Ritmo: ${formatPace(card.paceSecPer100m)} /100 m` : null;

  const e = card.energy;
  const energy =
    e.kind === "estimate"
      ? { text: `≈ ${nf.format(e.kcal)} kcal (estimado)`, note: `${BASIS_NOTE[e.basis]} Es una estimación: tu gasto real puede ser distinto.`, addWeight: false }
      : e.kind === "needs_weight"
        ? { text: "Energía estimada", note: "Registra tu peso para ver cuánta energía gastaste (estimado).", addWeight: true }
        : null;

  const progress = card.progress.map((p) => {
    // Se lee el historial del último año: no se afirma "la primera" de toda la vida.
    if (p.kind === "first_of_sport") return `Tu primera sesión de ${sport} registrada en el último año: desde la próxima podrás compararte.`;
    if (p.kind === "pace_vs_recent") {
      const ref = `tu ritmo reciente (${formatPace(p.recentSecPer100m)}, ${p.sessions === 1 ? "tu última nadada con distancia" : `tus últimas ${p.sessions} nadadas con distancia`})`;
      if (p.deltaSec === 0) return `Mismo ritmo que ${ref}.`;
      return `${Math.abs(p.deltaSec)} s/100 m más ${p.deltaSec < 0 ? "rápido" : "lento"} que ${ref}.`;
    }
    // Por distancia solo se comparan nadadas con distancia: se dice "mayor distancia", no "más larga".
    if (p.metric === "distance") return `Tu mayor distancia en una sesión de los últimos 28 días: ${nf.format(p.value)} m.`;
    return `Tu sesión de ${sport} más larga de los últimos 28 días: ${p.value} min.`;
  });

  return {
    title,
    pace,
    energy,
    worked: card.worked
      ? {
          title: ARTICLE[card.sportId] ? `Qué trabaja ${ARTICLE[card.sportId]} ${sport}` : "Qué trabaja este deporte",
          groups: card.worked.groups,
          caveat: card.worked.caveat,
          sources: `${card.worked.sources.length === 1 ? "Fuente" : "Fuentes"}: ${card.worked.sources.join(", ")} (en la investigación del proyecto).`,
        }
      : null,
    progress,
  };
}
