// Propuesta de registrar una sesión hablando (ADR 0023, 3b-2b). Sin I/O. Revisa lo pedido con las mismas reglas del
// formulario de Registrar (`parseLogInput`) y de `complete_session` (sesión de esta semana o la anterior, no futura, no movida), y
// arma la tarjeta. Al aplicarla, `completeSession` vuelve a validar todo.
import { addDays, isIsoDate, RULES, weekStartOf, type ISODate } from "@coach/core";
import { saidDistanceM, saidMinutes } from "@coach/agent";
import type { ToolOutcome } from "@coach/agent";
import { findSession, sportIdOf, type CoachSession } from "@/lib/coach/find-session";
import { engineLines, type PlanEvaluation } from "@/lib/coach/plan-proposal";
import { dayLabel, refuse, type LogExtraProposal, type LogSessionProposal } from "@/lib/coach/proposals";
import type { EditRequest } from "@/lib/plan/edit-request";
import { loggedSummary, parseLogInput } from "@/lib/plan/log-input";
import { STALE } from "@/lib/plan/plan-messages";

export type { CoachSession } from "@/lib/coach/find-session";

/**
 * Distancias tan cortas que casi seguro son una confusión de unidades del modelo (mandó 5 pensando en km): se
 * rechazan pidiendo confirmar. Es un resguardo del coach, no una regla del registro (el formulario no cambia).
 */
const MIN_PLAUSIBLE_M: Record<string, number> = { swimming: 25, running: 100, hiking: 100 };
const DISTANCE_SPORTS = new Set(["swimming", "running", "hiking"]);

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * `propose_log_session`. Busca la sesión de ese día con ese deporte (o con ese plan B), revisa los datos y arma la
 * tarjeta. Nunca completa datos: si falta algo (la intensidad, por ejemplo), el error se lo dice al modelo para que
 * pregunte. Si ese deporte no estaba en el plan ese día, la tarjeta la agrega como hecha (ADR 0034).
 */
export async function proposeLogSession(
  args: Record<string, unknown>,
  w: {
    today: ISODate;
    sessions: CoachSession[];
    names: Record<string, string>;
    /** Lo que escribió la persona en esta conversación: los minutos y la distancia tienen que salir de ahí. */
    userSaid?: string[];
    /** Prueba de un cambio al plan de esa semana con el flujo de Editar (para lo que no estaba en el plan). */
    evaluate: (req: EditRequest) => Promise<PlanEvaluation>;
  },
): Promise<ToolOutcome> {
  const { today } = w;
  const name = (id: string) => w.names[id] ?? id;
  const weekStart = weekStartOf(today);
  // La anterior también se puede registrar, una semana más (ADR 0035).
  const oldest = addDays(weekStart, -7);
  if (!isIsoDate(args.date)) return refuse("Fecha inválida: usa YYYY-MM-DD.");
  const date = args.date;
  if (date > today) return refuse("Solo se registra lo que ya hiciste: esa fecha todavía no llega.");
  if (date < oldest) return refuse(`Solo se registran sesiones de esta semana o la pasada (desde el ${oldest}). Las anteriores ya cerraron.`);
  const lastWeek = date < weekStart;

  const found = findSession(args, date, w, {
    notFound: "Ese deporte no está en la app. Pregunta cuál es.",
    twins: "Esas sesiones son iguales: que la registre en Inicio, tocando la sesión que hizo. Explícaselo.",
  });
  const extraSport = !found.ok && found.notInPlan ? sportIdOf(args.sport, w.names) : null;
  if (!found.ok && extraSport === null) return found.outcome;
  const sportId = found.ok ? found.sportId : extraSport!;

  // Mismos campos que el formulario. La distancia llega en metros; trote y trekking la piden en km.
  if (args.durationMin !== undefined && !isNum(args.durationMin)) return refuse("durationMin debe ser un número de minutos.");
  if (args.distanceM !== undefined && args.distanceM !== null && !isNum(args.distanceM)) return refuse("distanceM debe ser un número de metros.");
  if (args.elevationM !== undefined && args.elevationM !== null && !isNum(args.elevationM)) return refuse("elevationM debe ser un número de metros.");
  // Las cifras tienen que estar en lo que escribió la persona (el modelo a veces copia las del plan).
  if (w.userSaid && isNum(args.durationMin) && !saidMinutes(w.userSaid, args.durationMin)) {
    return refuse(`La persona no dijo ${args.durationMin} minutos: pregúntale cuántos minutos fueron (no uses los del plan).`);
  }
  const distanceM = isNum(args.distanceM) && DISTANCE_SPORTS.has(sportId) ? args.distanceM : null;
  if (distanceM !== null && distanceM < MIN_PLAUSIBLE_M[sportId]!) {
    return refuse(`distanceM va en METROS (5 km = 5000). ${distanceM} m es muy poco: confirma la distancia con la persona.`);
  }
  if (w.userSaid && distanceM !== null && !saidDistanceM(w.userSaid, distanceM)) {
    return refuse(`La persona no dijo esa distancia (${distanceM} m): pregúntale o regístrala sin distancia.`);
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
  const summary = loggedSummary(v) + ".";
  const title = `${dayLabel(date, today)}: Registrar ${name(sportId).toLowerCase()}`;
  const estado = "Se muestra como tarjeta; la persona decide con Aplicar. Todavía NO está registrado: no digas que ya quedó.";
  const nota = ignored.length ? { nota: `En ${name(sportId).toLowerCase()} no se anota ${ignored.join(" ni ")}: no quedará registrado.` } : {};

  if (!found.ok) {
    // El plan admite menos minutos por sesión que el registro, y siempre pide intensidad (natación con metros no la
    // anota): eso es solo lo planificado; el registro guarda lo que hizo.
    const req: LogExtraProposal["req"] = {
      kind: "add",
      session: { date, sportId, durationMin: Math.min(v.durationMin, RULES.maxSessionMinutes), intensity: v.intensity ?? "moderate" },
      done: true,
    };
    let ev: PlanEvaluation;
    try {
      ev = await w.evaluate(req);
    } catch {
      return refuse("No pude revisar tu plan ahora. Que lo intente en un rato o la registre en Inicio.");
    }
    const r = ev.result;
    if (r.kind !== "save" || !ev.planId) {
      const why =
        r.kind === "confirm"
          ? r.warnings.map((x) => x.message).join(" ")
          : r.kind === "error" && r.message !== STALE
            ? r.message
            : "Tu plan se está poniendo al día: que abra Inicio y lo vuelva a pedir.";
      return refuse(`No se puede registrar: ${why} Explícaselo con tus palabras.`);
    }
    // Lo que tenía hoy y sigue pendiente: registrar otra cosa no lo da por hecho.
    const left = date === today ? r.rpc.sessions.filter((s) => s.date === today && s.status === "pending").map((s) => name(s.sportId).toLowerCase()) : [];
    const detail = [
      summary,
      w.sessions.some((s) => s.date === date && s.status === "done")
        ? "No estaba en tu plan: se agrega como hecha. Ese día ya contaba para tu meta."
        : `No estaba en tu plan: se agrega como hecha y ese día cuenta para ${lastWeek ? "la meta de la semana pasada" : "tu meta"}.`,
      left.length ? `Lo que tenías para hoy sigue pendiente (${left.join(" y ")}).` : "",
      // Lo que dice el motor (la meta, lo que queda) es de la semana en curso.
      ...(lastWeek ? [] : engineLines(r)),
      sportId === "gym" ? "Los ejercicios se anotan en Inicio → la sesión → Registrar." : "",
    ]
      .filter(Boolean)
      .join(" ");
    const extraProposal: LogExtraProposal = { kind: "log_extra", date, planId: ev.planId, req, form, title: `${title} fuera del plan`, detail };
    return { forModel: { propuesta: `${extraProposal.title} (${detail})`, estado, ...nota }, proposal: extraProposal };
  }

  const { session, plannedOf } = found;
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
    title,
    detail: [summary, ...extra].join(" "),
  };
  return {
    forModel: {
      propuesta: `${proposal.title} (${proposal.detail})`,
      estado,
      ...nota,
    },
    proposal,
  };
}
