import type { CardAchievements } from "../achievements-text";
import type { GymCardView } from "./gym-card-text";
// Textos de la tarjeta después de cada sesión (fase 3a-6). El core decide los datos (postSessionCard);
// aquí solo se dicen en español de Chile, sin inventar nada que no esté en la tarjeta.
import type { PostSessionCard, WeekStep } from "@coach/core";

export type CardView = {
  title: string;
  pace: string | null;
  /** null: el deporte no tiene datos de energía (no se dice nada). */
  /** `addWeight`: falta tu peso (la hoja ofrece registrarlo). */
  energy: { text: string; note: string; addWeight: boolean } | null;
  /** Lo que trabaja el deporte según los estudios (no lo que midió tu sesión). */
  worked: { title: string; groups: { label: string; muscles: string[] }[]; caveat: string | null; sources: string } | null;
  progress: string[];
  /** Trekking con nombre: tu tiempo en ese cerro vs. tus salidas anteriores parecidas (ADR 0020). */
  route: { title: string; text: string; note: string | null } | null;
  /** Gimnasio con ejercicios: volumen y mejores pesos (ADR 0019, paso 5b). */
  gym?: GymCardView;
  /** Logros de esta sesión (ADR 0022, 3a-2). */
  achievements?: CardAchievements;
  /** Qué le sumó a tu semana (UX-4, ADR 0031). */
  week?: WeekStep;
};

const nf = new Intl.NumberFormat("es-CL");
const kmf = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });
/** Artículo para "Qué trabaja la natación" / "el tenis". */
const ARTICLE: Partial<Record<string, string>> = { swimming: "la", tennis: "el", football: "el", hiking: "el", running: "el" };

/** 155 → "2:35" (minutos:segundos por 100 m). */
export function formatPace(secPer100m: number): string {
  const s = Math.round(secPer100m);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** 142 → "2 h 22 min"; 45 → "45 min". */
export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

function routeView(r: NonNullable<PostSessionCard["route"]>): NonNullable<CardView["route"]> {
  if (r.kind === "first_time") {
    return { title: r.name, text: `Primera vez que registras ${r.name}: la próxima vez que vayas compararemos tu tiempo.`, note: null };
  }
  if (r.kind === "not_comparable") {
    return {
      title: r.name,
      text: `Ya registraste ${r.name}, pero con otra distancia o desnivel (más de 10% de diferencia): no comparamos tiempos de rutas distintas.`,
      note: null,
    };
  }
  const ref = r.comparable === 1 ? `tu salida parecida anterior (${formatDuration(r.bestMin)})` : `tu mejor vez (${formatDuration(r.bestMin)}, de ${r.comparable} salidas)`;
  const text =
    r.deltaMin === 0
      ? `Mismo tiempo que ${ref}.`
      : `${formatDuration(Math.abs(r.deltaMin))} ${r.deltaMin < 0 ? "menos" : "más"} que ${ref}.`;
  const note = [
    "Es el tiempo total de la salida, con pausas y bajada.",
    r.assumed ? "A alguna salida le falta la distancia o el desnivel, así que no pudimos confirmar que fuera la misma ruta." : null,
  ]
    .filter(Boolean)
    .join(" ");
  return { title: r.name, text, note };
}

const BASIS_NOTE = {
  // La investigación lo promete: el ritmo promedio incluye pausas, así que el MET por velocidad queda bajo.
  speed: "Según tu velocidad y tu peso. Tu ritmo promedio incluye las pausas, así que la estimación queda baja.",
  intensity: "Según la intensidad que registraste y tu peso.",
  default: "Con intensidad moderada (no registraste intensidad) y tu peso.",
  runSpeed:
    "Según tu velocidad y tu peso. Se usa la fila del Compendium que no supera tu velocidad, así que la estimación queda baja.",
  grade: "Según la pendiente (desnivel ÷ distancia) y tu peso. La pendiente promedio incluye las bajadas, así que la estimación queda baja.",
} as const;

export function cardView(card: PostSessionCard, sportName: string): CardView {
  const sport = sportName.toLocaleLowerCase("es-CL");
  // Trote y trekking en km (ADR 0019); natación en metros.
  const inKm = card.sportId === "running" || card.sportId === "hiking";
  const distText = card.distanceM ? (inKm ? `${kmf.format(card.distanceM / 1000)} km` : `${nf.format(card.distanceM)} m`) : null;
  const elevText = card.elevationGainM !== null ? `${nf.format(card.elevationGainM)} m de desnivel` : null;
  const title = [`${sportName}: ${card.durationMin} min`, distText, elevText].filter(Boolean).join(", ");
  const pace =
    card.paceSecPer100m !== null
      ? `Ritmo: ${formatPace(card.paceSecPer100m)} /100 m`
      : card.paceSecPerKm !== null
        ? `Ritmo: ${formatPace(card.paceSecPerKm)} /km`
        : null;

  const e = card.energy;
  const energy =
    e.kind === "estimate"
      ? {
          text: `≈ ${nf.format(e.kcal)} kcal (estimado)`,
          // La velocidad del trote se justifica distinto que la de natación (investigación §6.1).
          note: `${BASIS_NOTE[e.basis === "speed" && card.sportId === "running" ? "runSpeed" : e.basis]} Es una estimación: tu gasto real puede ser distinto.`,
          addWeight: false,
        }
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
    route: card.route ? routeView(card.route) : null,
  };
}
