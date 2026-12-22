import type { PlannedSession } from "@coach/core";
import { weekdayNameEs } from "./dates";
import { intensityInfo } from "./intensity";

type Input = {
  /** La semana antes y después, completa (también lo hecho): así "descanso" solo se dice si no queda nada ese día. */
  before: PlannedSession[];
  after: PlannedSession[];
  /** Sesiones que cambiaste tú: ya sabes qué les pasó. */
  ignore?: PlannedSession[];
  /** Días que ya entrenaste, también con registros fuera del plan: no son descanso. */
  trainedDates?: ReadonlySet<string> | readonly string[];
  today: string;
  sportNames: Record<string, string>;
};

const sameSession = (a: PlannedSession, b: PlannedSession) =>
  a.sportId === b.sportId && a.durationMin === b.durationMin && a.intensity === b.intensity && a.alt?.sportId === b.alt?.sportId;

/**
 * Qué cambió en lo pendiente desde hoy, día por día ("viernes, gimnasio (antes, natación); …"); null si nada.
 * Con el nombre del día y nunca "hoy": el texto queda guardado con el plan.
 */
export function planChanges({ before, after, ignore = [], trainedDates = [], today, sportNames }: Input): string | null {
  const trained = new Set(trainedDates);
  const name = (id: string) => (sportNames[id] ?? id).toLocaleLowerCase("es-CL");
  const names = (list: PlannedSession[]) => list.map((s) => name(s.sportId)).join(" y ");
  const pendingOn = (list: PlannedSession[], date: string) =>
    list.filter((s) => s.date === date && s.status === "pending" && !ignore.includes(s));
  const isRest = (list: PlannedSession[], date: string) => !trained.has(date) && !list.some((s) => s.date === date && s.status !== "skipped");

  const dates = [...new Set([...before, ...after].map((s) => s.date))].filter((d) => d >= today).sort();
  const parts = dates.flatMap((date) => {
    const was = pendingOn(before, date);
    // Se descuentan de a una las que quedaron iguales.
    const now = pendingOn(after, date).filter((s) => {
      const i = was.findIndex((x) => sameSession(x, s));
      if (i >= 0) was.splice(i, 1);
      return i < 0;
    });
    const day = weekdayNameEs(date);
    if (!was.length && !now.length) return [];
    const [a] = was;
    const [b] = now;
    if (a && b && was.length === 1 && now.length === 1 && a.sportId === b.sportId) return [`${day}, ${names(now)}${sameSportChange(a, b, name)}`];
    if (!now.length) return [isRest(after, date) ? `${day}, descanso (antes, ${names(was)})` : `${day}, ya no va ${names(was)}`];
    if (!was.length) {
      if (isRest(before, date)) return [`${day}, ${names(now)} (antes, descanso)`];
      // "Se suma" solo si ese día queda otra cosa: si moviste la que había, esta es la única.
      return [isRest(after.filter((s) => !now.includes(s)), date) ? `${day}, ${names(now)}` : `${day}, se suma ${names(now)}`];
    }
    return [`${day}, ${names(now)} (antes, ${names(was)})`];
  });
  return parts.length ? parts.join("; ") : null;
}

/** Mismo deporte: solo lo que cambió (minutos, intensidad o plan B). */
function sameSportChange(a: PlannedSession, b: PlannedSession, name: (id: string) => string): string {
  const now: string[] = [];
  const was: string[] = [];
  if (a.durationMin !== b.durationMin) {
    now.push(`${b.durationMin} min`);
    was.push(`${a.durationMin} min`);
  }
  if (a.intensity !== b.intensity) {
    const level = (s: PlannedSession) => intensityInfo(s.intensity).label.toLocaleLowerCase("es-CL");
    now.push(`intensidad ${level(b)}`);
    was.push(level(a));
  }
  if (a.alt?.sportId !== b.alt?.sportId) {
    now.push(b.alt ? `plan B ${name(b.alt.sportId)}` : "sin plan B");
    was.push(a.alt ? `plan B ${name(a.alt.sportId)}` : "sin plan B");
  }
  return `, ${now.join(", ")} (antes, ${was.join(", ")})`;
}
