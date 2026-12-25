// Propuesta de cambiar el plan (ADR 0023, 3b-2c). Arma el pedido igual que la hoja de Editar y lo prueba con el
// mismo flujo (`planEdit`, puro) ANTES de mostrar la tarjeta. Si el motor ve advertencias, no hay tarjeta: el coach
// explica el riesgo y manda a Editar, donde se aceptan sesión por sesión (decisión del dueño, ADR 0018).
// Al aplicarla, `editPlan` vuelve a hacer todo con el plan al día. Sin I/O: la prueba llega como `evaluate`.
import { isIsoDate, type ISODate, type SessionChanges } from "@coach/core";
import { saidMinutes, type ToolOutcome } from "@coach/agent";
import { findSession, sportIdOf, type CoachSession } from "@/lib/coach/find-session";
import { dayLabel, refuse, type PlanChangeProposal } from "@/lib/coach/proposals";
import type { EditFlowResult } from "@/lib/plan/edit-flow";
import { REARRANGED_ON_EDIT, STALE } from "@/lib/plan/plan-messages";
import { parseEditRequest, type EditRequest } from "@/lib/plan/edit-request";
import { longDateEs } from "@/lib/plan/dates";

const INTENSITY: Record<string, string> = { easy: "suave", moderate: "moderada", hard: "exigente" };
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Lo que devuelve la prueba: el plan que se probó y el resultado del flujo de Editar. */
export type PlanEvaluation = { planId: string | null; result: EditFlowResult };

/** "sábado 19 de diciembre · tenis · 60 min · moderada" */
function describe(x: { date: string; sportId: string; durationMin: number; intensity: string }, name: (id: string) => string) {
  return `${lower(longDateEs(x.date))} · ${name(x.sportId).toLowerCase()} · ${x.durationMin} min · ${INTENSITY[x.intensity] ?? x.intensity}`;
}

/** La alternativa del motor (mismos campos que un cambio), en palabras. */
export function describeChanges(c: SessionChanges, name: (id: string) => string): string {
  return [
    c.date ? `el ${lower(longDateEs(c.date))}` : null,
    c.sportId ? name(c.sportId).toLowerCase() : null,
    c.durationMin ? `${c.durationMin} min` : null,
    c.intensity ? INTENSITY[c.intensity] : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Lo que dice el motor de un cambio ya probado: si reacomoda la semana, la meta y sus avisos. */
export function engineLines(r: Extract<EditFlowResult, { kind: "save" }>): string[] {
  const rationale = r.rpc.rationale;
  // La primera oración es "Editaste tu semana." o la de reacomodar: lo demás (la meta, si faltan días) va tal cual.
  const cut = rationale.indexOf(". ");
  const first = cut === -1 ? rationale : rationale.slice(0, cut + 1);
  const rest = cut === -1 ? "" : rationale.slice(cut + 2);
  return [
    rationale.startsWith(REARRANGED_ON_EDIT)
      ? `Al aplicarlo, el motor reacomoda lo que queda de la semana${first.slice(REARRANGED_ON_EDIT.length)}`
      : "",
    rest,
    ...r.notices,
  ].filter(Boolean);
}

/**
 * `propose_plan_change`: update (mover o cambiar una sesión), remove (quitarla: un día menos o que el motor la
 * reubique) o add (agregar una; en un día pasado, queda como hecha).
 */
export async function proposePlanChange(
  args: Record<string, unknown>,
  w: {
    today: ISODate;
    sessions: CoachSession[];
    names: Record<string, string>;
    evaluate: (req: EditRequest) => Promise<PlanEvaluation>;
    /** Lo que escribió la persona: los minutos de una sesión nueva o cambiada tienen que salir de ahí. */
    userSaid?: string[];
  },
): Promise<ToolOutcome> {
  const { today } = w;
  const name = (id: string) => w.names[id] ?? id;
  if (!isIsoDate(args.date)) return refuse("Fecha inválida: usa YYYY-MM-DD.");
  const date = args.date;
  const action = args.action;

  let raw: unknown;
  let original: CoachSession | null = null;
  if (action === "add") {
    const sportId = sportIdOf(args.sport, w.names);
    if (!sportId) return refuse("Ese deporte no está en la app. Pregunta cuál es.");
    if (!isNum(args.durationMin) || typeof args.intensity !== "string") {
      return refuse("Para agregar una sesión faltan los minutos o la intensidad: pregúntalos, no los inventes.");
    }
    if (w.userSaid && !saidMinutes(w.userSaid, args.durationMin)) {
      return refuse(`La persona no dijo ${args.durationMin} minutos: pregúntale cuánto rato quiere (no lo inventes).`);
    }
    raw = { kind: "add", session: { date, sportId, durationMin: args.durationMin, intensity: args.intensity }, ...(date < today ? { done: true } : {}) };
  } else if (action === "update" || action === "remove") {
    const found = findSession(args, date, w, {
      notFound: "Explícaselo: solo se pueden cambiar sesiones que están en el plan.",
      twins: "Esas sesiones son iguales: que haga el cambio en Inicio, tocando la sesión. Explícaselo.",
    });
    if (!found.ok) return found.outcome;
    // Nombró el plan B: lo que se cambia en el plan es la sesión principal (y sus minutos), no el plan B.
    if (found.sportId !== found.session.sport_id) {
      return refuse(
        `Eso es el plan B de la sesión de ${name(found.session.sport_id).toLowerCase()} de ese día: el cambio se pide sobre esa sesión ` +
          "(nómbrala por su deporte) o se hace en Inicio → la sesión → Editar. Explícaselo.",
      );
    }
    original = found.session;
    if (action === "remove") {
      if (args.mode !== "fewer" && args.mode !== "relocate") {
        return refuse("Falta saber qué quiere: entrenar un día menos esta semana (fewer) o que el motor la pase a otro día (relocate). Pregúntale.");
      }
      raw = { kind: "remove", sessionId: original.id, mode: args.mode };
    } else {
      const changes: Record<string, unknown> = {};
      if (args.newDate !== undefined) {
        if (!isIsoDate(args.newDate)) return refuse("newDate inválida: usa YYYY-MM-DD.");
        if (args.newDate !== original.date) changes.date = args.newDate;
      }
      if (args.newSport !== undefined) {
        const s = sportIdOf(args.newSport, w.names);
        if (!s) return refuse("Ese deporte no está en la app. Pregunta cuál es.");
        if (s !== original.sport_id) changes.sportId = s;
      }
      if (args.durationMin !== undefined) {
        if (!isNum(args.durationMin)) return refuse("durationMin debe ser un número de minutos.");
        if (args.durationMin !== original.duration_min) {
          if (w.userSaid && !saidMinutes(w.userSaid, args.durationMin)) {
            return refuse(`La persona no dijo ${args.durationMin} minutos: pregúntale cuánto rato quiere (no lo inventes).`);
          }
          changes.durationMin = args.durationMin;
        }
      }
      // Pedir lo que ya tiene no es un cambio (y marcaría la sesión como tuya sin razón).
      if (args.intensity !== undefined && args.intensity !== original.intensity) changes.intensity = args.intensity;
      if (Object.keys(changes).length === 0) return refuse("Ese cambio deja la sesión igual: no hay nada que cambiar.");
      raw = { kind: "update", sessionId: original.id, changes };
    }
  } else {
    return refuse("action debe ser update, remove o add.");
  }

  const req = parseEditRequest(raw);
  if (!req.ok) return refuse("Datos inválidos para el cambio (minutos entre 1 y el máximo, intensidad easy/moderate/hard).");

  let ev: PlanEvaluation;
  try {
    ev = await w.evaluate(req.value);
  } catch {
    return refuse("No pude revisar tu plan ahora. Que lo intente en un rato o lo haga en Inicio.");
  }
  const r = ev.result;
  if (r.kind === "error") {
    const message = r.message === STALE ? "Tu plan se está poniendo al día: que abra Inicio y lo vuelva a pedir." : r.message;
    return refuse(`No se puede hacer ese cambio: ${message} Explícaselo con tus palabras.`);
  }
  if (r.kind === "confirm") {
    const alts = r.warnings.map((x) => x.alternative).filter((a): a is SessionChanges => !!a && Object.keys(a).length > 0);
    return refuse(
      `Ese cambio tiene advertencias del motor: ${r.warnings.map((x) => x.message).join(" ")} ` +
        (alts.length ? `Alternativa sin esa advertencia: ${describeChanges(alts[0]!, name)}. ` : "") +
        "No hay tarjeta: explícale el riesgo con honestidad. Si igual lo quiere, lo acepta él mismo en Inicio → la sesión → Editar. " +
        (alts.length ? "Si prefiere la alternativa, puedes proponerla." : ""),
    );
  }
  if (!ev.planId) return refuse("No encontré tu plan de esta semana: que abra Inicio.");

  // Resumen del cambio + lo que dice el motor (si reacomoda la semana, la meta) + sus avisos.
  const v = req.value;
  let title: string;
  let what: string;
  if (v.kind === "add") {
    const past = v.session.date < today;
    title = `${dayLabel(v.session.date, today)}: ${past ? "registrar" : "agregar"} ${name(v.session.sportId).toLowerCase()}${past ? " fuera del plan" : ""}`;
    what = `${v.session.durationMin} min · ${INTENSITY[v.session.intensity]}. ${past ? "Queda como hecha." : "Es una sesión extra."}`;
  } else if (v.kind === "remove") {
    title = `${dayLabel(original!.date, today)}: quitar ${name(original!.sport_id).toLowerCase()}`;
    // "Reubícala" sin otro día posible no llega aquí: planEdit la rechaza (NO_OTHER_DAY o GOAL_COVERED).
    what = v.mode === "fewer" ? "Esta semana entrenas un día menos." : "El motor la pasa a otro día de esta semana.";
  } else {
    title = `${dayLabel(original!.date, today)}: cambiar ${name(original!.sport_id).toLowerCase()}`;
    what = `Queda: ${describe(
      {
        date: v.changes.date ?? original!.date,
        sportId: v.changes.sportId ?? original!.sport_id,
        durationMin: v.changes.durationMin ?? original!.duration_min,
        intensity: v.changes.intensity ?? original!.intensity ?? "",
      },
      name,
    )}.`;
  }
  const detail = [what, ...engineLines(r)].join(" ");
  const proposal: PlanChangeProposal = { kind: "plan_change", date: v.kind === "add" ? v.session.date : original!.date, planId: ev.planId, req: v, title, detail };
  return {
    forModel: {
      propuesta: `${title}. ${detail}`,
      estado: "El motor lo revisó sin advertencias. Se muestra como tarjeta; la persona decide con Aplicar. Todavía NO está aplicado.",
    },
    proposal,
  };
}
