// Textos del toro de los logros (UX-3, ADR 0030). Solo formato: piezas y niveles los decide core (bullParts).
import { BULL_MAX_LEVEL, bullLevels, bullParts, closestPart, type Achievements, type BullLevels, type BullPart, type BullSteps } from "@coach/core";
import { milestoneTitle, progressText, ratioOf, shortDate } from "./achievements-text";

const PARTS: Record<BullPart, { name: string; rule: string; start: string }> = {
  horns: { name: "Cuernos", rule: "Crecen con tu racha de semanas cumpliendo la meta. Si la racha se corta, no se achican; si cambias tu meta, se recalculan.", start: "" },
  head: { name: "Cabeza", rule: "Se arma con tus horas entrenando, en cualquier deporte.", start: "" },
  goggles: { name: "Antiparras", rule: "Se llenan con los km que nadas.", start: "antiparras (natación con distancia)" },
  headband: { name: "Cintillo", rule: "Se pinta con los km que trotas.", start: "cintillo (trote con distancia)" },
  bell: { name: "Cencerro", rule: "Se llena con el desnivel que subes en trekking.", start: "cencerro (trekking con desnivel)" },
  ball: { name: "Pelota", rule: "Se pinta con tus sesiones de tenis.", start: "pelota en el cuerno (tenis)" },
  scarf: { name: "Bufanda", rule: "Se teje con tus sesiones de fútbol.", start: "bufanda (fútbol)" },
  barbell: { name: "Barra", rule: "Suma discos con tus sesiones de gimnasio o de peso corporal.", start: "barra (gimnasio o peso corporal)" },
};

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
  /** Cómo aparecen las demás piezas. En natación, trote y trekking hace falta anotar la distancia o el desnivel. */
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
  const closest = closestPart(all);
  return {
    levels: bullLevels(all),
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
    locked: locked.length ? `Otras piezas aparecen al registrar su deporte: ${list.format(locked)}.` : null,
  };
}

export type NextPiece = { part: BullPart; levels: BullLevels; name: string; title: string; progress: string; ratio: number };

/** La próxima pieza para Inicio: la más cerca de subir. null si aún no avanzas hacia ninguna o no se puede afirmar. */
export function nextPieceView(a: Achievements, complete: boolean): NextPiece | null {
  if (!complete) return null;
  const parts = bullParts(a);
  const p = closestPart(parts);
  if (!p?.next || p.next.current <= 0) return null;
  return {
    part: p.part,
    levels: bullLevels(parts),
    name: PARTS[p.part].name,
    title: milestoneTitle(p.next.milestone),
    progress: progressText(p.next),
    ratio: ratioOf(p.next),
  };
}

/** "Cuernos: nivel 2 de 6." por cada pieza que subió con un registro. */
export const stepLines = (s: BullSteps): string[] => s.parts.map((p) => `${PARTS[p].name}: nivel ${s.after[p]} de ${BULL_MAX_LEVEL[p]}.`);
