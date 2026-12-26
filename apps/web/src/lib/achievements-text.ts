// Textos de los logros (fase 3a, ADR 0022). Solo formato: qué se ganó y cuánto falta lo decide core (achievements).
import { ACHIEVEMENTS, type Achievements, type BullSteps, type Milestone, type NextMilestone, type PersonalRecord, type SessionSport } from "@coach/core";
import { formatPace } from "./plan/log-input";
import { formatDuration } from "./plan/post-session-text";

export type AchievementsView = {
  next: { key: string; title: string; progress: string; ratio: number }[];
  earned: { key: string; title: string; date: string }[];
  records: { key: string; title: string; value: string; detail: string }[];
  /** El historial se cortó: no se muestran acumulados ni récords (no se pueden afirmar). */
  partial: boolean;
  /** No se pudieron leer los ejercicios del gimnasio: faltan esos récords. */
  gymMissing: boolean;
};

const nf = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });
const n = (x: number) => nf.format(x);
const df = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** "30 nov 2026" */
export const shortDate = (iso: string) => df.format(new Date(`${iso}T12:00:00Z`)).replace(/\./g, "").replace(/ de /g, " ");

const plural = (x: number, one: string, many: string) => `${n(x)} ${x === 1 ? one : many}`;
/** "Tu otra sesión no" / "Ninguna de tus otras 3 sesiones" (+ "… la superó"). */
const others = (k: number, one: string, many: string) => (k === 1 ? `Tu otra ${one}` : `Ninguna de tus otras ${n(k)} ${many}`);

const SESSIONS_OF: Record<SessionSport, string> = { tennis: "de tenis", football: "de fútbol", strength: "de fuerza" };

export function milestoneTitle(m: Milestone): string {
  switch (m.kind) {
    case "streak":
      return `${plural(m.weeks, "semana", "semanas")} seguidas cumpliendo tu meta`;
    case "hours":
      return `${plural(m.hours, "hora", "horas")} entrenando`;
    case "distance":
      return `${n(m.km)} km ${m.sportId === "swimming" ? "nadados" : "trotados"}`;
    case "elevation":
      return `${n(m.meters)} m de desnivel subidos`;
    case "sessions":
      return `${plural(m.count, "sesión", "sesiones")} ${SESSIONS_OF[m.sport]}`;
  }
}

function key(m: Milestone): string {
  switch (m.kind) {
    case "streak":
      return `streak--${m.weeks}`;
    case "hours":
      return `hours--${m.hours}`;
    case "distance":
      return `distance-${m.sportId}-${m.km}`;
    case "elevation":
      return `elevation--${m.meters}`;
    case "sessions":
      return `sessions-${m.sport}-${m.count}`;
  }
}

export function progressText(x: NextMilestone): string {
  const m = x.milestone;
  if (m.kind === "streak") {
    return `Llevas ${plural(x.current, "semana", "semanas")}; te ${x.remaining === 1 ? "falta 1 semana" : `faltan ${n(x.remaining)} semanas`}.`;
  }
  if (m.kind === "sessions") {
    return `Llevas ${plural(x.current, "sesión", "sesiones")}; te ${x.remaining === 1 ? "falta 1" : `faltan ${n(x.remaining)}`}.`;
  }
  // Menos de una hora: en minutos ("te faltan 6 min" se entiende mejor que "0,1 h").
  if (m.kind === "hours" && x.remaining < 1) {
    const min = Math.max(1, Math.ceil(x.remaining * 60));
    return `Llevas ${n(x.current)} h; te ${min === 1 ? "falta 1 min" : `faltan ${min} min`}.`;
  }
  const unit = m.kind === "hours" ? "h" : m.kind === "distance" ? "km" : "m";
  return `Llevas ${n(x.current)} ${unit}; te ${x.remaining === 1 ? "falta" : "faltan"} ${n(x.remaining)} ${unit}.`;
}

/** Avance hacia el siguiente hito, de 0 a 1. */
export const ratioOf = (x: NextMilestone) => (x.target > 0 ? Math.max(0, Math.min(1, x.current / x.target)) : 0);

function recordView(r: PersonalRecord, i: number): AchievementsView["records"][number] {
  const k = `${r.kind}-${i}`;
  switch (r.kind) {
    case "swim_pace": {
      const min = n(ACHIEVEMENTS.SWIM_RECORD_MIN_M / 1000);
      return {
        key: k,
        title: "Mejor ritmo nadando",
        value: `${formatPace(r.secPer100m)} /100 m`,
        detail:
          r.previousSecPer100m !== null
            ? `${n(r.distanceM)} m el ${shortDate(r.date)}. Antes: ${formatPace(r.previousSecPer100m)} /100 m. Solo cuentan sesiones de ${min} km o más.`
            : r.count === 1
              ? `${n(r.distanceM)} m el ${shortDate(r.date)}. Es tu única sesión de ${min} km o más: la próxima, a superarla.`
              : `${n(r.distanceM)} m el ${shortDate(r.date)}. ${others(r.count - 1, "sesión", "sesiones")} de ${min} km o más ${r.count - 1 === 1 ? "no la superó" : "la superó"}.`,
      };
    }
    case "run_pace": {
      const min = n(ACHIEVEMENTS.RUN_RECORD_MIN_M / 1000);
      return {
        key: k,
        title: "Mejor ritmo trotando",
        value: `${formatPace(r.secPerKm)} /km`,
        detail:
          r.previousSecPerKm !== null
            ? `${n(r.distanceM / 1000)} km el ${shortDate(r.date)}. Antes: ${formatPace(r.previousSecPerKm)} /km. Solo cuentan salidas de ${min} km o más.`
            : r.count === 1
              ? `${n(r.distanceM / 1000)} km el ${shortDate(r.date)}. Es tu única salida de ${min} km o más: la próxima, a superarla.`
              : `${n(r.distanceM / 1000)} km el ${shortDate(r.date)}. ${others(r.count - 1, "salida", "salidas")} de ${min} km o más ${r.count - 1 === 1 ? "no la superó" : "la superó"}.`,
      };
    }
    case "route_time":
      return {
        key: k,
        title: `Mejor tiempo en ${r.route}`,
        value: formatDuration(r.durationMin),
        detail: r.assumed
          ? `El ${shortDate(r.date)}. Antes: ${formatDuration(r.previousMin)} con el mismo nombre; a una de las dos salidas le falta la distancia o el desnivel, así que no pudimos confirmar que fuera la misma ruta. Lo has subido ${r.times} veces.`
          : `El ${shortDate(r.date)}. Antes: ${formatDuration(r.previousMin)} en una salida comparable. Lo has subido ${r.times} veces.`,
      };
    case "gym_weight":
      return {
        key: k,
        title: `Mejor peso en ${r.exercise.toLocaleLowerCase("es-CL")}`,
        value: `${n(r.kg)} kg`,
        detail: r.days === 1 ? `El ${shortDate(r.date)}. Es el único día que lo anotaste con kg.` : `El ${shortDate(r.date)}: tu mejor marca entre ${r.days} días con kg anotados.`,
      };
  }
}

export function achievementsView(a: Achievements, partial: boolean, gymMissing = false): AchievementsView {
  return {
    next: a.next.map((x) => ({
      key: key(x.milestone),
      title: milestoneTitle(x.milestone),
      progress: progressText(x),
      ratio: ratioOf(x),
    })),
    // Los más recientes primero.
    earned: [...a.earned].reverse().map((e) => ({ key: key(e.milestone), title: milestoneTitle(e.milestone), date: shortDate(e.date) })),
    records: a.records.map(recordView),
    partial,
    gymMissing,
  };
}

/** `bull`: el toro antes y después de esta sesión, si subió alguna pieza (ADR 0030). */
export type CardAchievements = { title: string; lines: string[]; bull?: BullSteps & { lines: string[] } };

/** Destacado de la tarjeta tras la sesión (3a-2): lo que logró este registro. null si nada. */
export function cardAchievementsView(x: { milestones: Milestone[]; records: PersonalRecord[] }): CardAchievements | null {
  const lines = [
    // Frases que dejan claro que es un total, no lo de esta sesión.
    ...x.milestones.map((m) => {
      switch (m.kind) {
        case "streak":
          return `Lograste ${plural(m.weeks, "semana", "semanas")} seguidas cumpliendo tu meta.`;
        case "hours":
          return `Llegaste a ${plural(m.hours, "hora", "horas")} entrenando en total.`;
        case "distance":
          return `Ya sumas ${n(m.km)} km ${m.sportId === "swimming" ? "nadados" : "trotados"} en total.`;
        case "elevation":
          return `Ya sumas ${n(m.meters)} m de desnivel subidos en total.`;
        case "sessions":
          return `Ya sumas ${plural(m.count, "sesión", "sesiones")} ${SESSIONS_OF[m.sport]} en total.`;
      }
    }),
    ...x.records.flatMap((r) => {
      switch (r.kind) {
        case "swim_pace":
          return r.previousSecPer100m === null
            ? []
            : [`Nuevo récord: tu mejor ritmo nadando, ${formatPace(r.secPer100m)} /100 m (antes ${formatPace(r.previousSecPer100m)}).`];
        case "run_pace":
          return r.previousSecPerKm === null
            ? []
            : [`Nuevo récord: tu mejor ritmo trotando, ${formatPace(r.secPerKm)} /km (antes ${formatPace(r.previousSecPerKm)}).`];
        case "route_time":
          return [
            `Nuevo récord en ${r.route}: ${formatDuration(r.durationMin)} (antes ${formatDuration(r.previousMin)})${
              r.assumed ? ", frente a una salida con el mismo nombre que no pudimos confirmar como la misma ruta" : ""
            }.`,
          ];
        case "gym_weight":
          return [];
      }
    }),
  ];
  if (lines.length === 0) return null;
  return { title: lines.length === 1 ? "¡Un logro!" : `¡${lines.length} logros!`, lines };
}
