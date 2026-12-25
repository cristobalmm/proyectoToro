// Propuestas del coach (ADR 0023, 3b-2). El modelo solo PROPONE: la app revisa la propuesta, la muestra como
// tarjeta y, si tocas "Aplicar", llama a la misma acción que usan los botones de Inicio, que vuelve a validar todo.
// Sin I/O: todo lo que necesita llega como argumento.
import { addDays, isIsoDate, weekStartOf, type ISODate } from "@coach/core";
import type { ToolOutcome } from "@coach/agent";
import type { EditRequest } from "@/lib/plan/edit-request";
import { longDateEs } from "@/lib/plan/dates";
import { adjustmentLabel, CHOICES, isDayChoice, isFacility, type DayAdjustment, type Facility } from "@/lib/plan/day-adjust";

/** Un ajuste de día propuesto (lo que recibe `saveDayAdjustment` al aplicarlo). */
export interface DayContextProposal {
  kind: "day_context";
  date: ISODate;
  choice: DayAdjustment["choice"];
  facilities: Facility[];
  includePrevDay: boolean;
  /** "Mañana, martes 15 de diciembre: Fuera de casa, hay piscina". */
  title: string;
  /** Qué significa y qué reemplaza. */
  detail: string;
}

/** Registrar una sesión del plan como hecha (lo que recibe `completeSession` al aplicarlo). */
export interface LogSessionProposal {
  kind: "log_session";
  date: ISODate;
  sessionId: string;
  /** Lo que hiciste: el deporte de la sesión o su plan B. */
  sportId: string;
  /** Los campos tal como los manda el formulario de Registrar. */
  form: { duration: string; distance: string; elevation: string; route: string; intensity: string };
  title: string;
  detail: string;
}

/**
 * Registrar una sesión que no estaba en el plan (lo que recibe `logEditedSession` al aplicarlo): se agrega al plan
 * como hecha, con su registro.
 */
export interface LogExtraProposal {
  kind: "log_extra";
  date: ISODate;
  /** El plan sobre el que se probó: si cambió, no se guarda nada. */
  planId: string;
  req: Extract<EditRequest, { kind: "add" }>;
  form: LogSessionProposal["form"];
  title: string;
  detail: string;
}

/** Un cambio al plan, ya probado con el flujo de Editar (lo que recibe `editPlan` al aplicarlo). */
export interface PlanChangeProposal {
  kind: "plan_change";
  /** Día de la sesión que cambia (o de la que se agrega). */
  date: ISODate;
  /** El plan sobre el que se probó: si cambió, `editPlan` no aplica nada. */
  planId: string;
  req: EditRequest;
  title: string;
  detail: string;
}

export type CoachProposal = DayContextProposal | LogSessionProposal | LogExtraProposal | PlanChangeProposal;

/**
 * Una tarjeta por cosa: por día (ajustes), por sesión (registros) y un solo cambio al plan por respuesta (cada uno
 * rehace la semana: el segundo quedaría sobre un plan viejo). La última reemplaza a la anterior.
 */
export const proposalKey = (p: CoachProposal) =>
  p.kind === "day_context"
    ? `day:${p.date}`
    : p.kind === "log_session"
      ? `log:${p.sessionId}`
      : p.kind === "log_extra"
        ? `extra:${p.date}:${p.req.session.sportId}`
        : "plan";

/** ¿Al aplicarla queda otra versión del plan? Entonces va sola: las demás quedarían sobre un plan viejo. */
const changesPlan = (key: string) => key === "plan" || key.startsWith("extra:");

/** Máximo de tarjetas por respuesta (si el modelo propone más, sobran). */
export const MAX_PROPOSALS = 3;

/** "Hoy, lunes 14 de diciembre", "Mañana, martes 15 de diciembre" o "Jueves 17 de diciembre". */
export function dayLabel(date: ISODate, today: ISODate): string {
  const long = longDateEs(date);
  if (date === today) return `Hoy, ${long.charAt(0).toLowerCase()}${long.slice(1)}`;
  if (date === addDays(today, 1)) return `Mañana, ${long.charAt(0).toLowerCase()}${long.slice(1)}`;
  return long;
}

const same = (a: DayAdjustment | undefined, b: DayAdjustment, today: ISODate) => {
  if (!a) return b.choice === "none";
  if (a.choice !== b.choice) return false;
  if (b.choice === "away") return [...a.facilities].sort().join() === [...b.facilities].sort().join();
  // Una víspera que ya pasó no se puede volver a pedir: no cuenta como diferencia.
  if (b.choice === "light" && addDays(b.date, -1) >= today) return a.includePrevDay === b.includePrevDay;
  return true;
};

/** "jueves 17 de diciembre" (o "hoy" / "mañana"), para usar dentro de una frase. */
const inSentence = (date: ISODate, today: ISODate) => {
  if (date === today) return "hoy";
  if (date === addDays(today, 1)) return "mañana";
  return longDateEs(date).toLowerCase();
};

export const refuse = (error: string): ToolOutcome => ({ forModel: { error } });

/**
 * `propose_day_context`: revisa lo que pidió el modelo con las mismas reglas que la hoja del día (desde hoy hasta
 * el domingo; instalaciones conocidas; víspera solo con "Carga normal" y si no es un día pasado) y arma la tarjeta.
 * Si algo no calza, devuelve el motivo al modelo (para que lo explique) y no hay tarjeta.
 */
export function proposeDayContext(
  args: Record<string, unknown>,
  w: {
    today: ISODate;
    current: Record<ISODate, DayAdjustment>;
    /** Días con "Carga normal" por ser la víspera de otro: día afectado → día de origen. */
    derivedFrom?: Record<ISODate, ISODate>;
  },
): ToolOutcome {
  const { today } = w;
  const sunday = addDays(weekStartOf(today), 6);
  if (!isIsoDate(args.date)) return refuse("Fecha inválida: usa YYYY-MM-DD.");
  const date = args.date;
  if (date < today || date > sunday) {
    return refuse(`Solo se pueden ajustar días desde hoy (${today}) hasta el domingo ${sunday}. Explícalo y no propongas otra fecha por tu cuenta.`);
  }
  if (!isDayChoice(args.choice)) return refuse("Ajuste inválido.");
  const choice = args.choice;

  const rawFacilities = args.facilities ?? [];
  if (!Array.isArray(rawFacilities) || rawFacilities.length > 4 || !rawFacilities.every(isFacility)) return refuse("Instalaciones inválidas.");
  const facilities = choice === "away" ? [...new Set(rawFacilities)].sort() : [];
  if (args.includePrevDay !== undefined && typeof args.includePrevDay !== "boolean") return refuse("includePrevDay debe ser true o false.");
  const prev = addDays(date, -1);
  // Igual que la hoja: la víspera solo cuenta con "Carga normal" y si no es un día pasado.
  const includePrevDay = choice === "light" && args.includePrevDay === true && prev >= today;

  const proposed: DayAdjustment = { date, choice, facilities, includePrevDay };
  const current = w.current[date];
  const anchor = current ? undefined : w.derivedFrom?.[date];
  if (anchor && (choice === "none" || choice === "light")) {
    return refuse(
      `Ese día ya tiene "Carga normal" por ser la víspera del ajuste de ${inSentence(anchor, today)} (${anchor}), ` +
        "y solo se cambia desde ese día. Explícaselo y pregunta si quiere cambiar el ajuste de ese día.",
    );
  }
  if (same(current, proposed, today)) {
    return refuse(choice === "none" ? "Ese día no tiene ningún ajuste: no hay nada que quitar." : "Ese día ya tiene exactamente ese ajuste: no hay nada que cambiar.");
  }

  const what = choice === "none" ? "Quitar el ajuste" : adjustmentLabel(proposed);
  const help = choice === "none" ? "Vuelve a contar lo que diga tu calendario." : CHOICES.find((c) => c.value === choice)!.help;
  const extra = [
    includePrevDay ? `También ${prev === today ? "hoy" : `el ${inSentence(prev, today)}`} (la víspera).` : null,
    current ? `Reemplaza: ${adjustmentLabel(current)}.` : null,
    // Los ajustes se combinan campo por campo (applyOverrides): solo "día pesado" pisa la carga de la víspera.
    anchor && choice === "heavy" ? `Reemplaza: Carga normal (víspera de ${inSentence(anchor, today)}).` : null,
    anchor && choice !== "heavy" ? `Se mantiene la Carga normal por la víspera de ${inSentence(anchor, today)}.` : null,
    "Al aplicarlo, tu plan se ajusta desde hoy.",
  ].filter(Boolean);
  const proposal: DayContextProposal = {
    kind: "day_context",
    date,
    choice,
    facilities,
    includePrevDay,
    title: `${dayLabel(date, today)}: ${what}`,
    detail: [help, ...extra].join(" "),
  };
  return {
    forModel: {
      propuesta: proposal.title,
      estado: "Se muestra como tarjeta; la persona decide con Aplicar. Todavía NO está aplicado: no digas que ya cambió.",
      // Pidió la víspera y no aplica (4.ª corrida de pnpm eval: "heavy" + víspera → el modelo dijo "y también el jueves").
      ...(args.includePrevDay === true && !includePrevDay && choice !== "none"
        ? {
            nota: `La víspera solo se incluye con "carga normal" (light) y si no es un día pasado: esta tarjeta es SOLO para ${
              date === today || date === addDays(today, 1) ? inSentence(date, today) : `el ${inSentence(date, today)}`
            }. No digas que incluye otro día.`,
          }
        : {}),
    },
    proposal,
  };
}

/**
 * Tope por respuesta, dentro de la tool (una instancia por mensaje): así el modelo sabe al tiro qué tarjetas
 * existen. Repetir lo mismo (el mismo día o la misma sesión) reemplaza su tarjeta; desde la cuarta, se rechaza.
 */
export function proposalLimiter(): (o: ToolOutcome) => ToolOutcome {
  const keys = new Set<string>();
  return (o) => {
    const p = o.proposal as CoachProposal | undefined;
    if (!p) return o;
    const key = proposalKey(p);
    if (keys.has(key)) {
      return { ...o, forModel: { ...(o.forModel as object), nota: "Reemplaza tu propuesta anterior para lo mismo: se muestra solo esta." } };
    }
    // Un cambio al plan va solo: un ajuste de día rehace el plan y un registro cambia sus estados, así que aplicar
    // uno dejaría al otro sobre un plan viejo (y no se aplicaría).
    if (keys.size > 0 && (changesPlan(key) || [...keys].some(changesPlan))) {
      return refuse(
        "Un cambio al plan o un registro fuera del plan va solo en su respuesta (aplicar otra tarjeta lo dejaría sobre un plan viejo): " +
          "propón uno y dile que lo otro lo ven después de aplicarlo.",
      );
    }
    if (keys.size >= MAX_PROPOSALS) {
      return refuse(`Ya hay ${MAX_PROPOSALS} propuestas en esta respuesta: esta no se muestra. Pídele que revise esas primero.`);
    }
    keys.add(key);
    return o;
  };
}

/** Las propuestas de una respuesta: una por cosa (gana la última) y como máximo MAX_PROPOSALS. */
export function finalProposals(list: unknown[]): CoachProposal[] {
  const byKey = new Map<string, CoachProposal>();
  for (const p of list as CoachProposal[]) {
    byKey.delete(proposalKey(p));
    byKey.set(proposalKey(p), p);
  }
  return [...byKey.values()].slice(-MAX_PROPOSALS);
}
