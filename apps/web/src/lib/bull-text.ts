// Textos del toro de los logros (UX-3, ADR 0030). Solo formato: piezas y niveles los decide core (bullParts).
import { bullParts, closestPart, type Achievements, type BullPart } from "@coach/core";
import { milestoneTitle, progressText, ratioOf, shortDate } from "./achievements-text";

const PARTS: Record<BullPart, { name: string; rule: string; start: string }> = {
  horns: { name: "Cuernos", rule: "Crecen con tu racha de semanas cumpliendo la meta. Si la racha se corta, no se achican; si cambias tu meta, se recalculan.", start: "" },
  head: { name: "Cabeza", rule: "Se arma con tus horas entrenando, en cualquier deporte.", start: "" },
  goggles: { name: "Antiparras", rule: "Se llenan con los km que nadas.", start: "antiparras (natación)" },
  headband: { name: "Cintillo", rule: "Se pinta con los km que trotas.", start: "cintillo (trote)" },
  bell: { name: "Cencerro", rule: "Se llena con el desnivel que subes en trekking.", start: "cencerro (trekking)" },
};

export type BullLevels = Record<BullPart, number>;

export type BullPartView = {
  part: BullPart;
  name: string;
  rule: string;
  level: number;
  max: number;
  /** null: pieza completa. */
  next: { title: string; progress: string; ratio: number } | null;
  /** Lo último ganado primero. */
  earned: { key: string; title: string; date: string }[];
};

export type BullView = {
  levels: BullLevels;
  summary: string;
  /** Piezas que ya partieron o que tienen un próximo hito. Las de otros deportes van en `locked`. */
  parts: BullPartView[];
  /** La que está más cerca de subir; es la que se muestra al abrir. */
  closest: BullPart | null;
  /** Falso si aún no avanzas hacia ningún hito: ahí no hay nada "más cerca". */
  closestStarted: boolean;
  /** Cómo aparecen las demás piezas. Puedes practicar el deporte y no verla: hace falta anotar la distancia o el desnivel. */
  locked: string | null;
};

const list = new Intl.ListFormat("es-CL", { type: "conjunction" });

/** null con el historial cortado: no se puede afirmar en qué nivel va cada pieza (ADR 0022). */
export function bullView(a: Achievements, partial: boolean): BullView | null {
  if (partial) return null;
  const all = bullParts(a);
  const open = all.filter((p) => p.level > 0 || p.next !== null);
  const locked = all.filter((p) => !open.includes(p)).map((p) => PARTS[p.part].start).filter(Boolean);
  const total = all.reduce((sum, p) => sum + p.level, 0);
  const levelOf = (part: BullPart) => all.find((p) => p.part === part)!.level;
  const closest = closestPart(all);
  return {
    levels: { horns: levelOf("horns"), head: levelOf("head"), goggles: levelOf("goggles"), headband: levelOf("headband"), bell: levelOf("bell") },
    summary:
      total === 0
        ? "Todavía es una silueta. Se arma con lo que registras."
        : `Llevas ${total === 1 ? "1 logro" : `${total} logros`}. Cada uno le suma algo a tu toro.`,
    parts: open.map((p) => ({
      part: p.part,
      name: PARTS[p.part].name,
      rule: PARTS[p.part].rule,
      level: p.level,
      max: p.max,
      next: p.next && { title: milestoneTitle(p.next.milestone), progress: progressText(p.next), ratio: ratioOf(p.next) },
      earned: [...p.earned].reverse().map((e) => ({ key: `${p.part}-${milestoneTitle(e.milestone)}`, title: milestoneTitle(e.milestone), date: shortDate(e.date) })),
    })),
    closest: closest?.part ?? null,
    closestStarted: (closest?.next?.current ?? 0) > 0,
    locked: locked.length ? `Otras piezas aparecen al anotar distancia o desnivel: ${list.format(locked)}.` : null,
  };
}
