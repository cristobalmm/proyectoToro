// Flujo de edición del plan (ADR 0017 §5, ADR 0018), puro: recibe la semana ya leída y devuelve qué guardar.
// plan-edit.ts hace la lectura y la escritura (edit_week_plan).
import {
  addDays,
  alternativeFor,
  applyPlanEdit,
  buildPlanContextV2,
  effectiveTargetDays,
  generateWeek,
  nextTargetAdjust,
  planBFor,
  plannedWeekLoad,
  unacceptedWarnings,
  validatePlanV2,
  type PlanCheck,
  type PlanEdit,
  type PlanReason,
  type RoutineSession,
  type PlannedSession,
  type SessionChanges,
  type SessionLog,
  type SportId,
  type GymRow,
} from "@coach/core";
import { weekdayNameEs } from "@/lib/plan/dates";
import { planChanges } from "@/lib/plan/plan-changes";
import { GOAL_COVERED, NO_OTHER_DAY, REARRANGED_ON_EDIT, STALE } from "@/lib/plan/plan-messages";
import { editErrorMessage, logDirective, needsRegenerate, type EditRequest, type LogDirective } from "@/lib/plan/edit-request";

/** Sesión del plan vigente, con el id de su fila (para re-enlazar sus registros en la versión nueva). */
export type StoredSession = PlannedSession & { sourceId: string };
/** Ejercicios anotados en un registro de gimnasio. */
export type GymLog = { logId: string; date: string; rows: GymRow[] };
/** Registro de entrenamiento, con la sesión a la que pertenece (si es un check-in por toque). */
export type StoredLog = SessionLog & { plannedSessionId: string | null; tap: boolean };

export type EditFlowState = {
  today: string;
  weekStart: string;
  planId: string | null;
  currentSessions: StoredSession[];
  baseTargetDays: number;
  targetDaysAdjust: number;
  sports: { sportId: SportId; typicalDurationMin: number }[];
  /** Deportes que necesitan compañero (no sirven de plan B). */
  partnerSports?: SportId[];
  /** Última vez de cada deporte (retomar, ADR 0021). */
  lastDoneBySport?: Record<string, string>;
  focusSportId: SportId | null;
  calendar: Parameters<typeof buildPlanContextV2>[0]["calendar"];
  logs: StoredLog[];
  prevWeekSessions: PlannedSession[];
  /** Ejercicios de los últimos 7 días; null si no se pudieron leer (ADR 0040). */
  gym?: GymLog[] | null;
  /** Recién empieza: lo que rearme el motor va suave (ADR 0045). */
  starting?: boolean;
  /** Tu plan fijo; vacío o null si la app arma la semana (ADR 0047). */
  routine?: RoutineSession[] | null;
  /** Nombres de los deportes, para decir qué cambió. */
  sportNames?: Record<string, string>;
};

export { GOAL_COVERED, NO_OTHER_DAY, REARRANGED_ON_EDIT, STALE } from "@/lib/plan/plan-messages";

export type EditWarning = { rule: string; message: string; alternative: SessionChanges | null };
export type SessionPayload = {
  sourceId?: string;
  date: string;
  sportId: string;
  durationMin: number;
  intensity: PlannedSession["intensity"];
  status: PlannedSession["status"];
  purpose?: PlannedSession["purpose"];
  reasons?: PlannedSession["reasons"];
  alt?: PlannedSession["alt"];
  editedByUser?: true;
} & Partial<LogDirective>;
export type EditFlowResult =
  | { kind: "error"; message: string }
  | { kind: "confirm"; planId: string; warnings: EditWarning[]; notices: string[] }
  | {
      kind: "save";
      notices: string[];
      rpc: {
        expectedPlanId: string;
        expectedStatuses: Record<string, string>;
        sessions: SessionPayload[];
        targetDaysAdjust: number;
        targetLoad: number;
        rationale: string;
        warnings: { rule: string; message: string }[];
        acceptedRules: string[];
      };
    };

/** Primera oración cuando una sesión tuya quedó con un bloqueo y el motor la reemplazó (ADR 0018 §3). */
export function releasedNote(n: number): string | null {
  if (n <= 0) return null;
  return n === 1
    ? "Una sesión que habías editado ya no se puede hacer ese día (calendario o ajustes), así que la reemplacé."
    : `${n} sesiones que habías editado ya no se pueden hacer esos días (calendario o ajustes), así que las reemplacé.`;
}

/**
 * ¿Hoy debe explicar este cambio del plan? Sí cuando cambió algo que no pediste tal cual: la adaptación diaria,
 * una sesión tuya que el motor reemplazó, o lo que reacomodó al editar. Lo demás no necesita nota.
 */
export function showsPlanNote(trigger: string | null | undefined, explanation: string | null | undefined): boolean {
  const text = explanation ?? "";
  if (trigger === "daily_adapt") return true;
  if (trigger === "user_edit") return text.startsWith(REARRANGED_ON_EDIT);
  return /^(Una sesión|\d+ sesiones) que habías editado/.test(text);
}
const NOT_YOURS =
  "Tu plan tiene una advertencia que no viene de esta edición. Recarga la página para ponerlo al día e inténtalo de nuevo.";

/** ¿Se conserva al rehacer la semana? Lo pasado, lo ya resuelto y lo que editaste tú (ADR 0018 §6). */
export function keptOnReplan(s: PlannedSession, today: string): boolean {
  return s.date < today || s.status !== "pending" || s.editedByUser === true;
}

/** Días con una sesión pendiente del motor: rehacer la semana respeta lo que ya se movió del plan fijo (ADR 0047). */
export function enginePendingDates(sessions: PlannedSession[], today: string): string[] {
  return sessions.filter((s) => s.date >= today && !keptOnReplan(s, today)).map((s) => s.date);
}

const involvedOf = (c: PlanCheck) => c.sessionIndexes ?? (c.sessionIndex !== undefined ? [c.sessionIndex] : []);
const involves = (c: PlanCheck, index: number) => involvedOf(c).includes(index);

/**
 * 1. Aplica la edición con el core. 2. Ajusta los registros que cambian (para que "qué días entrenaste" sea
 * el de después de editar). 3. Si editaste un día pasado o pediste "reubícala", rearma lo del motor desde hoy.
 * 4. Valida: un bloqueo nunca se guarda; una advertencia nueva de la sesión que editas se guarda solo si la
 * aceptaste sobre el mismo plan que viste (`expectedPlanId`). Una advertencia ajena a tu edición es un error.
 */
export function planEdit(
  w: EditFlowState,
  req: EditRequest,
  acceptedRules: string[],
  expectedPlanId: string | null,
): EditFlowResult {
  const fail = (message: string): EditFlowResult => ({ kind: "error", message });
  // Toda edición es sobre el plan que viste (también "agregar" y las advertencias que confirmaste).
  if (!w.planId || expectedPlanId !== w.planId) return fail(STALE);

  const sportOf = req.kind === "add" ? req.session.sportId : req.kind === "update" ? req.changes.sportId : undefined;
  if (sportOf !== undefined && !w.sports.some((s) => s.sportId === sportOf)) {
    return fail("Ese deporte no está entre los tuyos. Agrégalo en Configuración.");
  }

  const current = w.currentSessions;
  let original: StoredSession | undefined;
  let edit: PlanEdit;
  if (req.kind === "add") {
    edit = { kind: "add", session: req.session, ...(req.done ? { done: true as const } : {}) };
  } else {
    const index = current.findIndex((s) => s.sourceId === req.sessionId);
    if (index < 0) return fail(STALE);
    original = current[index];
    edit = req.kind === "remove" ? { kind: "remove", index, mode: req.mode } : { kind: "update", index, changes: req.changes };
  }
  const applied = applyPlanEdit(current, edit, { weekStart: w.weekStart, today: w.today });
  if (!applied.ok) return fail(editErrorMessage(applied.error));

  const targetDaysAdjust = nextTargetAdjust(w.baseTargetDays, w.targetDaysAdjust, applied.targetDelta);
  const targetDays = effectiveTargetDays(effectiveTargetDays(w.baseTargetDays, 0), targetDaysAdjust);

  // Registros después de la edición: sin los por toque que cambian, con su versión corregida.
  const before = new Map(current.map((s) => [s.sourceId, s]));
  const directives = new Map<PlannedSession, LogDirective>();
  for (const s of applied.sessions) {
    const sourceId = (s as Partial<StoredSession>).sourceId;
    const d = logDirective(sourceId ? before.get(sourceId) : undefined, s);
    if (d) directives.set(s, d);
  }
  const touched = new Set([...directives.keys()].map((s) => (s as Partial<StoredSession>).sourceId).filter(Boolean));
  const logs: SessionLog[] = w.logs.filter((l) => !(l.tap && l.plannedSessionId && touched.has(l.plannedSessionId)));
  for (const [s, d] of directives) {
    if (d.log !== "write") continue;
    const sourceId = (s as Partial<StoredSession>).sourceId;
    const old = w.logs.find((l) => l.tap && sourceId && l.plannedSessionId === sourceId);
    const pick = <K extends "date" | "sportId" | "durationMin" | "intensity">(k: K) => (old && !d.logFields.includes(k) ? old[k] : s[k]);
    logs.push({ ...(old ?? { source: "manual" as const }), date: pick("date"), sportId: pick("sportId"), durationMin: pick("durationMin"), intensity: pick("intensity") });
    // La sesión es nueva en esta edición (nunca la del plan leído): se puede completar aquí.
    if (d.logFields.includes("intensity")) s.loggedIntensity = s.intensity;
  }
  // Los ejercicios siguen a su registro: si lo cambiaste de día o lo quitaste, no quedan en la fecha vieja (ADR 0040).
  const gym = w.gym?.flatMap((g) => {
    const log = logs.find((l) => l.id === g.logId);
    return log ? [{ ...g, date: log.date }] : [];
  }) ?? w.gym;
  const { context, trainedDates } = buildPlanContextV2({
    weekStart: w.weekStart,
    today: w.today,
    calendar: w.calendar,
    logs,
    prevWeekSessions: w.prevWeekSessions,
    gym,
  });

  // Fútbol con plan B (ADR 0021): si moviste la sesión de día o la cambiaste a fútbol, el plan B se recalcula para
  // ese día con las reglas del motor (o desaparece si ese día no hay ninguno posible).
  if (applied.index !== null && original) {
    const e = applied.sessions[applied.index]!;
    if (e.date !== original.date || e.sportId !== original.sportId) {
      const alt = planBFor(e.sportId, e.date, { sports: w.sports, partnerSports: w.partnerSports, context });
      // Se modifica la misma sesión (no una copia): `directives` la usa como clave.
      if (alt) e.alt = alt;
      else delete e.alt;
    }
  }
  const edited = applied.index !== null ? applied.sessions[applied.index]! : null;

  // Al quitar una sesión, el motor no la vuelve a poner ese mismo día ("reubícala" la cambia de día).
  const removedDate = req.kind === "remove" ? original!.date : null;
  const genContext = removedDate ? { ...context, availableDates: context.availableDates.filter((d) => d !== removedDate) } : context;

  // Ya hiciste algo hoy fuera del plan (ADR 0034): lo que tenías pendiente hoy se conserva al rearmar…
  const doneToday = req.kind === "add" && req.done === true && req.session.date === w.today;
  const pendingToday = (s: PlannedSession) => s.date === w.today && s.status === "pending";

  /** Valida la semana (opcionalmente rearmando lo del motor desde hoy, y soltando lo pendiente de hoy). */
  const evaluate = (rearm: boolean, dropToday = false) => {
    let sessions: PlannedSession[] = applied.sessions;
    let shortBy = 0;
    if (rearm) {
      // Se conserva además la sesión que editaste y las que cambian su registro, aunque sigan siendo del motor
      // (p. ej. desmarcar hoy una hecha): si no, se perdería tu edición y su registro quedaría colgando.
      const kept = sessions.filter((s) => {
        if (s === edited || directives.has(s)) return true;
        if (doneToday && pendingToday(s)) return !dropToday;
        return keptOnReplan(s, w.today);
      });
      const r = generateWeek({
        targetDays,
        sports: w.sports,
        partnerSports: w.partnerSports,
        lastDoneBySport: w.lastDoneBySport,
        focusSportId: w.focusSportId,
        context: genContext,
        existingSessions: kept,
        trainedDates,
        starting: w.starting,
        routine: w.routine,
        // Después de tu edición: la que moviste o quitaste ya no ocupa su día.
        plannedDates: enginePendingDates(applied.sessions, w.today),
      });
      sessions = [...kept, ...r.sessions];
      shortBy = r.shortBy;
    }
    const editedIndex = edited ? sessions.indexOf(edited) : -1;
    const check = validatePlanV2(sessions, context);
    // La sesión que estás editando aún no tiene tu visto bueno: sus advertencias se confirman ahora.
    const forCheck = sessions.map((s, i) => (i === editedIndex ? { ...s, editedByUser: false } : s));
    const needs = unacceptedWarnings(check, forCheck);
    const foreign = needs.some((x) => editedIndex < 0 || !involves(x, editedIndex));
    // ¿Alguna advertencia toca una sesión del motor? Entonces primero la mueve el motor (ADR 0018 §3).
    const engineInvolved = needs.some((x) => involvedOf(x).some((i) => i !== editedIndex && sessions[i]?.editedByUser !== true));
    return { sessions, shortBy, editedIndex, check, needs, foreign, engineInvolved };
  };

  // Lo del motor se rearma si cambiaron los hechos o pediste "reubícala"; también si tu edición dejó una
  // advertencia que toca sesiones del motor (p. ej. al quitar una sesión su exigente pasa a ser "demasiadas",
  // o pusiste una exigente pegada a una del motor): el motor nunca guarda advertencias propias.
  let regenerated = needsRegenerate(req, original, w.today);
  let result = evaluate(regenerated);
  if (!regenerated && (result.foreign || result.engineInvolved)) {
    regenerated = true;
    result = evaluate(true);
  }
  // …salvo que con eso el plan no se pueda guardar (tope diario, o lo pendiente de hoy ya tenía una advertencia, p. ej.
  // no cabe en tu horario): un hecho no se rechaza, cede lo pendiente.
  if (doneToday && (result.check.blocks.length > 0 || result.foreign)) {
    regenerated = true;
    result = evaluate(true, true);
  }
  const { sessions, shortBy, editedIndex, check, needs } = result;
  if (check.blocks.length > 0) return fail(check.blocks.map((b) => b.message).join(" "));
  if (result.foreign) return fail(NOT_YOURS);
  const closedWeek = w.today > addDays(w.weekStart, 6);
  // Los avisos hablan de lo que queda de "esta semana": en una que ya terminó no dicen nada útil.
  const notices = closedWeek ? [] : check.notices.map((n) => n.message);
  if (req.kind === "remove" && req.mode === "relocate") {
    const pending = (list: PlannedSession[]) => list.filter((s) => s.status === "pending" && s.date >= w.today);
    const left = pending(sessions);
    if (left.length < pending(current).length) return fail(shortBy > 0 ? NO_OTHER_DAY : GOAL_COVERED);
    notices.push(pendingDaysNotice(left.map((s) => s.date)));
  }
  if (needs.some((x) => !acceptedRules.includes(x.rule))) {
    return {
      kind: "confirm",
      planId: w.planId,
      notices,
      warnings: needs.map((x) => ({ rule: x.rule, message: x.message, alternative: alternativeFor(x, sessions, context, editedIndex) })),
    };
  }

  // Sin rearmar, las sesiones del motor vecinas al día editado (el de antes y el nuevo) conservan razones que
  // dependían de sus vecinos ("separado", "exigente", "suave porque viene después de una exigente"): ya no
  // necesariamente son ciertas, así que se quitan. Las demás siguen describiendo lo que decidió el motor.
  const touchedDays = regenerated ? [] : [original?.date, edited?.date].filter((d): d is string => Boolean(d));
  const payload: SessionPayload[] = sessions.map((s) => {
    const sourceId = (s as Partial<StoredSession>).sourceId;
    const d = directives.get(s);
    return {
      ...(sourceId ? { sourceId } : {}),
      date: s.date,
      sportId: s.sportId,
      durationMin: s.durationMin,
      intensity: s.intensity,
      status: s.status,
      ...(s.purpose ? { purpose: s.purpose } : {}),
      ...(() => {
        if (!s.reasons || s.editedByUser) return {};
        const reasons = touchedDays.length ? pruneNeighborReasons(s.reasons, s.date, touchedDays) : s.reasons;
        return reasons.length ? { reasons } : {};
      })(),
      ...(s.alt ? { alt: s.alt } : {}),
      ...(s.editedByUser ? { editedByUser: true as const } : {}),
      ...(d ?? {}),
    };
  });

  // Qué movió el motor. Lo que cambiaste tú no se repite, salvo al pedir otro día: ahí lo resolvió el motor.
  const yours = [edited, req.kind === "remove" && req.mode === "relocate" ? null : original].filter((s): s is PlannedSession => Boolean(s));
  const changes = regenerated
    ? planChanges({ before: current, after: sessions, ignore: yours, trainedDates, today: w.today, sportNames: w.sportNames ?? {} })
    : null;

  return {
    kind: "save",
    notices,
    rpc: {
      expectedPlanId: w.planId,
      expectedStatuses: Object.fromEntries(current.map((s) => [s.sourceId, s.status])),
      sessions: payload,
      targetDaysAdjust,
      targetLoad: plannedWeekLoad(sessions, w.today),
      // En una semana que ya pasó no quedan horarios: no se habla de lo que no cabe.
      rationale: editRationale(targetDays, regenerated, closedWeek ? 0 : shortBy, changes),
      warnings: needs.map((x) => ({ rule: x.rule, message: x.message })),
      acceptedRules: [...new Set(needs.map((x) => x.rule))],
    },
  };
}

/** En qué días quedó lo pendiente después de reubicar (el motor puede mover también otras sesiones suyas). */
export function pendingDaysNotice(dates: string[]): string {
  const names = [...new Set(dates)].sort().map(weekdayNameEs);
  if (dates.length === 1) return `Con este cambio, te queda una sesión el ${names[0]}.`;
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names.at(-1)}` : names[0];
  return `Con este cambio, te quedan sesiones el ${list}.`;
}

/** Explicación honesta de la versión editada (la primera oración es la que muestra Hoy). */
function editRationale(targetDays: number, regenerated: boolean, shortBy: number, changes: string | null): string {
  const days = (n: number) => (n === 1 ? "1 día" : `${n} días`);
  // Si al rearmar quedó todo igual, no se dice "reacomodé".
  const parts = [changes ? `${REARRANGED_ON_EDIT}: ${changes}.` : "Editaste tu semana."];
  parts.push(targetDays === 0 ? "Esta semana tu meta es 0 días." : `Tu meta de esta semana: ${days(targetDays)}.`);
  // Con meta 7 siempre queda 1 día de descanso: eso no es falta de horarios.
  const lacking = shortBy - (targetDays === 7 ? 1 : 0);
  if (regenerated && lacking > 0) {
    parts.push(`Con los horarios que quedan esta semana ${lacking === 1 ? "no cabe 1 día" : `no caben ${days(lacking)}`} de tu meta.`);
  }
  return parts.join(" ");
}

const NEIGHBOR_CODES = new Set(["spread", "available", "hard", "recovery"]);
/** Quita las razones que dependen de los días vecinos si la sesión está el mismo día o al lado de un día editado. */
export function pruneNeighborReasons(reasons: PlanReason[], date: string, touchedDays: string[]): PlanReason[] {
  const near = touchedDays.some((d) => d === date || addDays(d, -1) === date || addDays(d, 1) === date);
  return near ? reasons.filter((r) => !NEIGHBOR_CODES.has(r.code)) : reasons;
}
