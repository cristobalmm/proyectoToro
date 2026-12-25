// Encontrar una sesión del plan por lo que dice la persona (día y deporte), sin mostrarle ids al modelo.
// Lo usan las propuestas de registrar (3b-2b) y de cambiar el plan (3b-2c). Sin I/O.
import type { ToolOutcome } from "@coach/agent";
import { refuse } from "@/lib/coach/proposals";

/** El id del deporte que nombró el modelo (por nombre o id), o null si no está en la app. */
export function sportIdOf(x: unknown, names: Record<string, string>): string | null {
  if (typeof x !== "string" || !x.trim()) return null;
  const t = norm(x);
  return Object.keys(names).find((id) => norm(id) === t || norm(names[id]!) === t) ?? null;
}

/** Sesión del plan vigente, como la lee el coach. */
export type CoachSession = {
  id: string;
  date: string;
  sport_id: string;
  alt_sport_id: string | null;
  status: string;
  duration_min: number;
  /** easy | moderate | hard (para describir cómo queda al cambiarla). */
  intensity?: string;
  /** Minutos del plan B (si tiene); si no, los de la sesión. */
  alt_duration_min?: number | null;
};

/** "Natación", "natacion" o "swimming" → lo mismo (sin mayúsculas ni tildes). */
export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

export type FoundSession =
  | {
      ok: true;
      session: CoachSession;
      /** El deporte nombrado: el de la sesión o su plan B. */
      sportId: string;
      /** Minutos planificados de lo nombrado (los del plan B si se nombró el plan B). */
      plannedOf: (s: CoachSession) => number;
    }
  /** notInPlan: se entendió el deporte, pero ese día no estaba en el plan. */
  | { ok: false; outcome: ToolOutcome; notInPlan?: true };

/**
 * La sesión de ese día con ese deporte (o con ese plan B), sin contar las movidas. Si hay dos, se elige con
 * `plannedMin` (minutos planificados); si siguen siendo iguales, el texto `twins` manda a Inicio.
 */
export function findSession(
  args: Record<string, unknown>,
  date: string,
  w: { sessions: CoachSession[]; names: Record<string, string> },
  texts: { notFound: string; twins: string },
): FoundSession {
  const no = (error: string): FoundSession => ({ ok: false, outcome: refuse(error) });
  const name = (id: string) => w.names[id] ?? id;
  const sportText = typeof args.sport === "string" ? norm(args.sport) : "";
  if (!sportText) return no("Falta el deporte.");
  const matches = (id: string | null) => id !== null && (norm(id) === sportText || norm(name(id)) === sportText);
  const ofDay = w.sessions.filter((s) => s.date === date && s.status !== "moved");
  const candidates = ofDay.filter((s) => matches(s.sport_id) || matches(s.alt_sport_id));
  if (candidates.length === 0) {
    const planned = ofDay.map((s) => name(s.sport_id) + (s.alt_sport_id ? ` (plan B: ${name(s.alt_sport_id)})` : ""));
    const e = no((planned.length ? `Ese día tu plan tenía ${planned.join(" y ")}, no eso. ` : "Ese día no había sesiones en tu plan. ") + texts.notFound);
    return e.ok ? e : { ...e, notInPlan: true };
  }
  const plannedOf = (s: CoachSession) => (matches(s.sport_id) ? s.duration_min : (s.alt_duration_min ?? s.duration_min));
  let pool = candidates;
  if (pool.length > 1 && args.plannedMin !== undefined) {
    pool = pool.filter((s) => plannedOf(s) === args.plannedMin);
    // Iguales también en minutos: no hay cómo distinguirlas desde el chat (y así no queda preguntando en círculo).
    if (pool.length > 1) return no(texts.twins);
  }
  if (pool.length !== 1) {
    const options = candidates.map((s) => `${plannedOf(s)} min${s.status === "done" ? " (ya registrada)" : ""}`).join(" o ");
    return no(`Ese día hay más de una sesión de ese deporte (planificadas: ${options}). Pregunta cuál fue y vuelve a llamar con plannedMin.`);
  }
  const session = pool[0]!;
  return { ok: true, session, sportId: matches(session.sport_id) ? session.sport_id : session.alt_sport_id!, plannedOf };
}
