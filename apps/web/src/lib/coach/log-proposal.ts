// Propuesta de registrar una sesión hablando (ADR 0023, 3b-2b). Sin I/O. Revisa lo pedido con las mismas reglas del
// formulario de Registrar (`parseLogInput`) y de `complete_session` (sesión de esta semana, no futura, no movida), y
// arma la tarjeta. Al aplicarla, `completeSession` vuelve a validar todo.
import { isIsoDate, weekStartOf, type ISODate } from "@coach/core";
import type { ToolOutcome } from "@coach/agent";
import { dayLabel, refuse, type LogSessionProposal } from "@/lib/coach/proposals";
import { loggedSummary, parseLogInput } from "@/lib/plan/log-input";

/** Sesión del plan vigente, como la lee el coach. */
export type CoachSession = {
  id: string;
  date: string;
  sport_id: string;
  alt_sport_id: string | null;
  status: string;
  duration_min: number;
  /** Minutos del plan B (si tiene); si no, los de la sesión. */
  alt_duration_min?: number | null;
};

/**
 * Distancias tan cortas que casi seguro son una confusión de unidades del modelo (mandó 5 pensando en km): se
 * rechazan pidiendo confirmar. Es un resguardo del coach, no una regla del registro (el formulario no cambia).
 */
const MIN_PLAUSIBLE_M: Record<string, number> = { swimming: 25, running: 100, hiking: 100 };
const DISTANCE_SPORTS = new Set(["swimming", "running", "hiking"]);

/** "Natación", "natacion" o "swimming" → lo mismo (sin mayúsculas ni tildes). */
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * `propose_log_session`. Busca la sesión de ese día con ese deporte (o con ese plan B), revisa los datos y arma la
 * tarjeta. Nunca completa datos: si falta algo (la intensidad, por ejemplo), el error se lo dice al modelo para que
 * pregunte. Una sesión fuera del plan no se registra aquí (se agrega en Inicio).
 */
export function proposeLogSession(
  args: Record<string, unknown>,
  w: { today: ISODate; sessions: CoachSession[]; names: Record<string, string> },
): ToolOutcome {
  const { today } = w;
  const name = (id: string) => w.names[id] ?? id;
  const weekStart = weekStartOf(today);
  if (!isIsoDate(args.date)) return refuse("Fecha inválida: usa YYYY-MM-DD.");
  const date = args.date;
  if (date > today) return refuse("Solo se registra lo que ya hiciste: esa fecha todavía no llega.");
  if (date < weekStart) return refuse(`Solo se registran sesiones de esta semana (desde el ${weekStart}). Las anteriores ya cerraron.`);

  const sportText = typeof args.sport === "string" ? norm(args.sport) : "";
  if (!sportText) return refuse("Falta el deporte.");
  const matches = (id: string | null) => id !== null && (norm(id) === sportText || norm(name(id)) === sportText);
  const ofDay = w.sessions.filter((s) => s.date === date && s.status !== "moved");
  const candidates = ofDay.filter((s) => matches(s.sport_id) || matches(s.alt_sport_id));
  if (candidates.length === 0) {
    const planned = ofDay.map((s) => name(s.sport_id) + (s.alt_sport_id ? ` (plan B: ${name(s.alt_sport_id)})` : ""));
    return refuse(
      (planned.length ? `Ese día tu plan tenía ${planned.join(" y ")}, no eso. ` : "Ese día no había sesiones en tu plan. ") +
        "Una sesión fuera del plan se registra en Inicio: toca ese día y agrégala. Explícaselo.",
    );
  }
  // Minutos planificados de lo que hizo: los del plan B si eso fue lo que hizo.
  const plannedOf = (s: CoachSession) => (matches(s.sport_id) ? s.duration_min : (s.alt_duration_min ?? s.duration_min));
  // Dos del mismo deporte ese día: se elige por los minutos planificados (plannedMin); si no, se pregunta.
  let pool = candidates;
  if (pool.length > 1 && args.plannedMin !== undefined) {
    pool = pool.filter((s) => plannedOf(s) === args.plannedMin);
    // Iguales también en minutos: no hay cómo distinguirlas desde el chat (y así no queda preguntando en círculo).
    if (pool.length > 1) return refuse("Esas sesiones son iguales: que la registre en Inicio, tocando la sesión que hizo. Explícaselo.");
  }
  if (pool.length !== 1) {
    const options = candidates.map((s) => `${plannedOf(s)} min${s.status === "done" ? " (ya registrada)" : ""}`).join(" o ");
    return refuse(`Ese día hay más de una sesión de ese deporte (planificadas: ${options}). Pregunta cuál fue y vuelve a llamar con plannedMin.`);
  }
  const session = pool[0]!;
  const sportId = matches(session.sport_id) ? session.sport_id : session.alt_sport_id!;

  // Mismos campos que el formulario. La distancia llega en metros; trote y trekking la piden en km.
  if (args.durationMin !== undefined && !isNum(args.durationMin)) return refuse("durationMin debe ser un número de minutos.");
  if (args.distanceM !== undefined && args.distanceM !== null && !isNum(args.distanceM)) return refuse("distanceM debe ser un número de metros.");
  if (args.elevationM !== undefined && args.elevationM !== null && !isNum(args.elevationM)) return refuse("elevationM debe ser un número de metros.");
  const distanceM = isNum(args.distanceM) && DISTANCE_SPORTS.has(sportId) ? args.distanceM : null;
  if (distanceM !== null && distanceM < MIN_PLAUSIBLE_M[sportId]!) {
    return refuse(`distanceM va en METROS (5 km = 5000). ${distanceM} m es muy poco: confirma la distancia con la persona.`);
  }
  // Lo que el modelo mandó y este deporte no anota: se le avisa para que no diga que quedó registrado.
  const ignored = [
    isNum(args.distanceM) && !DISTANCE_SPORTS.has(sportId) ? "la distancia" : null,
    (isNum(args.elevationM) || (typeof args.route === "string" && args.route.trim() !== "")) && sportId !== "hiking"
      ? "el desnivel y el cerro"
      : null,
  ].filter(Boolean);
  const form = {
    duration: isNum(args.durationMin) ? String(args.durationMin) : "",
    distance:
      distanceM === null ? "" : sportId === "running" || sportId === "hiking" ? String(distanceM / 1000) : sportId === "swimming" ? String(distanceM) : "",
    elevation: sportId === "hiking" && isNum(args.elevationM) ? String(args.elevationM) : "",
    route: sportId === "hiking" && typeof args.route === "string" ? args.route.slice(0, 200) : "",
    intensity: typeof args.intensity === "string" ? args.intensity : "",
  };
  const parsed = parseLogInput({ sportId, ...form });
  if (!parsed.ok) {
    return refuse(
      `No se puede registrar así: ${Object.values(parsed.errors).join(" ")} ` +
        "Pregúntale el dato que falta o revisa con la persona; no lo inventes.",
    );
  }

  const v = parsed.value;
  const extra = [
    sportId !== session.sport_id ? `Como plan B de tu sesión de ${name(session.sport_id).toLowerCase()}.` : null,
    isNum(args.durationMin) && args.durationMin === plannedOf(session) ? `Son los mismos minutos que lo planificado: revisa que sea lo que hiciste.` : null,
    session.status === "done" ? "Reemplaza lo que habías registrado en esa sesión." : null,
    session.status === "skipped" ? "Estaba marcada como no hecha: queda como hecha." : null,
    sportId === "gym" ? "Los ejercicios se anotan en Inicio → la sesión → Registrar (si ya tenía, se conservan)." : null,
  ].filter(Boolean);
  const proposal: LogSessionProposal = {
    kind: "log_session",
    date,
    sessionId: session.id,
    sportId,
    form,
    title: `${dayLabel(date, today)}: Registrar ${name(sportId).toLowerCase()}`,
    detail: [loggedSummary(v) + ".", ...extra].join(" "),
  };
  return {
    forModel: {
      propuesta: `${proposal.title} (${proposal.detail})`,
      estado: "Se muestra como tarjeta; la persona decide con Aplicar. Todavía NO está registrado: no digas que ya quedó.",
      ...(ignored.length ? { nota: `En ${name(sportId).toLowerCase()} no se anota ${ignored.join(" ni ")}: no quedará registrado.` } : {}),
    },
    proposal,
  };
}
