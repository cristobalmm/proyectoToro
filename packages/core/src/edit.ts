// Edición del plan (ADR 0018). Puro: sin I/O.
import { addDays, isIsoDate, weekStartOf } from "./dates";
import { FIXED_DURATION_SPORTS, roomOn, roundDown, roundedSpikeCap, validatePlanV2 } from "./planner";
import type { PlanCheck, PlanContextV2, PlanValidationV2 } from "./planner";
import type { ISODate, PlannedSession, SessionStatus } from "./types";

export type EditCtx = { weekStart: ISODate; today: ISODate };
export type SessionChanges = Partial<Pick<PlannedSession, "date" | "sportId" | "durationMin" | "intensity" | "status">>;
export type PlanEdit =
  | { kind: "update"; index: number; changes: SessionChanges }
  /** fewer: entrenar un día menos esta semana · relocate: que el motor la ponga en otro día (ADR 0018 §4). */
  | { kind: "remove"; index: number; mode: "fewer" | "relocate" }
  /** done: ya la hiciste, fuera del plan (también hoy). Sin él, desde hoy queda pendiente. */
  | { kind: "add"; session: Pick<PlannedSession, "date" | "sportId" | "durationMin" | "intensity">; done?: true };
export type EditError = "index_out_of_range" | "outside_week" | "crosses_today" | "invalid_status" | "not_removable" | "not_editable";
export type EditResult =
  | { ok: true; sessions: PlannedSession[]; targetDelta: -1 | 0 | 1; index: number | null }
  | { ok: false; error: EditError };

/** Una sesión editada es tuya y pierde `purpose`: ese campo describe la intención del motor (ADR 0018 §6). */
function asEdited(s: PlannedSession): PlannedSession {
  const { purpose: _purpose, reasons: _reasons, ...rest } = s;
  return { ...rest, editedByUser: true };
}

/** Solo los campos que se pueden editar: los datos pueden llegar desde JSON con claves de más. */
const EDITABLE = ["date", "sportId", "durationMin", "intensity", "status"] as const;
function pickChanges(changes: SessionChanges): SessionChanges {
  const out: Record<string, unknown> = {};
  for (const k of EDITABLE) if (changes[k] !== undefined) out[k] = changes[k];
  return out as SessionChanges;
}

/** ¿El día queda cubierto (cuenta para la meta)? Hecha, o pendiente de hoy en adelante. */
function covers(s: PlannedSession, date: ISODate, today: ISODate): boolean {
  return s.date === date && (s.status === "done" || (s.status === "pending" && s.date >= today));
}

/** ¿Ese estado tiene sentido en esa fecha? Lo hecho u omitido ya pasó (o es hoy); lo pendiente es de hoy en adelante. */
function statusFits(status: SessionStatus, date: ISODate, today: ISODate): boolean {
  if (status === "done" || status === "skipped") return date <= today;
  if (status === "pending") return date >= today;
  return false; // "moved" es un estado heredado de v1: nunca se asigna al editar.
}

/**
 * Aplica una edición tuya al plan (ADR 0018). No valida reglas de entrenamiento (eso es `validatePlanV2`):
 * solo que la edición sea posible. Nunca modifica la entrada; mantiene el orden (lo nuevo va al final).
 */
export function applyPlanEdit(sessions: PlannedSession[], edit: PlanEdit, ctx: EditCtx): EditResult {
  const weekEnd = addDays(ctx.weekStart, 7);
  const inWeek = (d: ISODate) => isIsoDate(d) && d >= ctx.weekStart && d < weekEnd;
  const fail = (error: EditError): EditResult => ({ ok: false, error });

  if (edit.kind === "add") {
    const { date, sportId, durationMin, intensity } = edit.session;
    if (!inWeek(date)) return fail("outside_week");
    // Pasado, o ya hecha hoy: es un hecho y cuenta para la meta. Desde hoy: es extra y sube la meta de la semana
    // (ADR 0018 §1, §4).
    // La meta cuenta días: una segunda sesión en un día que ya cuenta no la sube.
    if (edit.done && date > ctx.today) return fail("invalid_status");
    const fact = date < ctx.today || edit.done === true;
    const added: PlannedSession = { date, sportId, durationMin, intensity, status: fact ? "done" : "pending", editedByUser: true };
    const newDay = !fact && !sessions.some((s) => covers(s, date, ctx.today));
    return { ok: true, sessions: [...sessions, added], targetDelta: newDay ? 1 : 0, index: sessions.length };
  }

  const { index } = edit;
  if (!Number.isInteger(index) || index < 0 || index >= sessions.length) return fail("index_out_of_range");
  const original = sessions[index]!;
  if (original.status === "moved") return fail("not_editable");
  if (!inWeek(original.date)) return fail("outside_week");

  if (edit.kind === "remove") {
    if (original.status !== "pending" || original.date < ctx.today) return fail("not_removable");
    return {
      ok: true,
      sessions: sessions.filter((_, i) => i !== index),
      // "Un día menos" solo si ese día queda libre: la meta cuenta días, no sesiones.
      targetDelta:
        edit.mode === "fewer" && !sessions.some((s, i) => i !== index && covers(s, original.date, ctx.today)) ? -1 : 0,
      index: null,
    };
  }

  const changes = pickChanges(edit.changes);
  const merged = { ...original, ...changes };
  // Solo cambiar el estado (marcarla hecha u omitida) no la vuelve tuya: el motor la sigue manejando.
  const owned = (["date", "sportId", "durationMin", "intensity"] as const).some((k) => merged[k] !== original[k]);
  let next = owned ? asEdited(merged) : merged;
  // El plan B es del deporte de la sesión: si cambias el deporte, ya no corresponde (ADR 0021).
  if (merged.sportId !== original.sportId && next.alt) {
    const { alt: _alt, ...rest } = next;
    next = rest;
  }
  if (!inWeek(next.date)) return fail("outside_week");
  // No se cruza "hoy": lo pasado sigue en el pasado y lo de hoy en adelante, desde hoy.
  if ((original.date < ctx.today) !== (next.date < ctx.today)) return fail("crosses_today");
  if (!statusFits(next.status, next.date, ctx.today)) return fail("invalid_status");
  return { ok: true, sessions: sessions.map((s, i) => (i === index ? next : s)), targetDelta: 0, index };
}

/** Sesiones a las que apunta una advertencia. */
function involvedOf(w: PlanCheck): number[] {
  return w.sessionIndexes ?? (w.sessionIndex !== undefined ? [w.sessionIndex] : []);
}

/**
 * Advertencias que no aceptaste tú (ADR 0018 §3): se tolera una advertencia solo si todas sus sesiones son
 * editadas por ti. Si no dice qué sesiones la causan, o involucra una del motor, es nueva.
 */
export function unacceptedWarnings(validation: PlanValidationV2, sessions: PlannedSession[]): PlanCheck[] {
  return validation.warnings.filter((w) => {
    const involved = involvedOf(w);
    return involved.length === 0 || !involved.every((i) => sessions[i]?.editedByUser === true);
  });
}

/**
 * Un cambio a la sesión `index` que quita esa advertencia (ADR 0018 §5), o null si no hay una alternativa segura.
 */
export function alternativeFor(warning: PlanCheck, sessions: PlannedSession[], ctx: PlanContextV2, index: number): SessionChanges | null {
  const s = sessions[index];
  if (!s) return null;
  // Una alternativa solo sirve si, aplicada, esa sesión no queda con bloqueos ni con advertencias que no tenía,
  // y la advertencia original desaparece. Las reglas viven en un solo lugar: validatePlanV2.
  const touches = (c: PlanCheck) => (c.sessionIndexes ?? (c.sessionIndex !== undefined ? [c.sessionIndex] : [])).includes(index);
  const before = new Set(validatePlanV2(sessions, ctx).warnings.filter(touches).map((w) => w.rule));
  before.delete(warning.rule);
  const safe = (changes: SessionChanges) => {
    const r = validatePlanV2(sessions.map((x, i) => (i === index ? { ...x, ...changes } : x)), ctx);
    return !r.blocks.some(touches) && r.warnings.filter(touches).every((w) => before.has(w.rule));
  };
  const checked = (changes: SessionChanges | null) => (changes && safe(changes) ? changes : null);

  /** El día libre más cercano donde la sesión queda limpia. */
  const otherDay = (): SessionChanges | null => {
    const weekEnd = addDays(ctx.weekStart, 7);
    const busy = new Set(
      sessions.filter((x, i) => i !== index && (x.status === "pending" || x.status === "done")).map((x) => x.date),
    );
    const distance = (d: ISODate) => Math.abs(Date.parse(d) - Date.parse(s.date));
    const free = [...new Set(ctx.availableDates)]
      .filter((d) => isIsoDate(d) && d >= ctx.weekStart && d < weekEnd && d >= ctx.fromDate && !busy.has(d))
      .sort((a, b) => distance(a) - distance(b) || a.localeCompare(b));
    return free.map((date) => ({ date })).find(safe) ?? null;
  };

  switch (warning.rule) {
    case "hard_back_to_back":
    case "no_hard_day":
      return s.intensity === "hard" ? checked({ intensity: "moderate" }) : null;
    case "session_spike": {
      const max = ctx.recentMaxMin?.[s.sportId];
      if (max === undefined || !Number.isFinite(max) || max < 1) return null;
      return checked({ durationMin: roundedSpikeCap(max, s.sportId) });
    }
    case "no_room": {
      // Un partido no se acorta: se busca otro día donde quepa.
      if (FIXED_DURATION_SPORTS.includes(s.sportId)) return otherDay();
      const room = roomOn(ctx, s.date);
      return Number.isFinite(room) ? checked({ durationMin: roundDown(room) }) : null;
    }
    case "date_not_available":
      return otherDay();
    default:
      return null;
  }
}

/** Meta de días de la semana: la del perfil más tu ajuste de esa semana (ADR 0018 §4), entre 0 y 7. */
export function effectiveTargetDays(base: number, adjust: number): number {
  const b = Number.isFinite(base) ? base : base === Number.POSITIVE_INFINITY ? 7 : 0;
  const a = Number.isFinite(adjust) ? adjust : 0;
  return Math.min(7, Math.max(0, Math.round(b + a)));
}

/**
 * Meta de la semana en que empezaste (ADR 0029): proporcional a los días que quedaban, contando el de partida, y al
 * menos 1. Con meta 3, si partes un jueves es 2. Partiendo un lunes, o sin fecha, es la meta completa. Con plan fijo
 * (`fixedWeekdays`, 0 = lunes), al menos los días de tu plan que quedaban (ADR 0047).
 */
export function firstWeekTargetDays(target: number, startedOn: ISODate | null, fixedWeekdays: number[] = []): number {
  const full = effectiveTargetDays(target, 0);
  if (full === 0 || !isIsoDate(startedOn)) return full;
  const elapsed = (Date.parse(startedOn) - Date.parse(weekStartOf(startedOn))) / 86_400_000;
  const fixedLeft = Math.min(full, fixedWeekdays.filter((d) => d >= elapsed).length);
  return Math.max(1, fixedLeft, Math.round((full * (7 - elapsed)) / 7));
}

/** Semanas con meta propia (lunes → días): la primera, si partiste a mitad (ADR 0029), y las que ajustaste (ADR 0018 §4). */
export function weekTargetsOf(
  target: number,
  startedOn: ISODate | null,
  adjusts: { weekStart: ISODate; adjust: number }[],
  fixedWeekdays: number[] = [],
): Partial<Record<ISODate, number>> {
  const full = effectiveTargetDays(target, 0);
  const out: Partial<Record<ISODate, number>> = {};
  const firstWeek = isIsoDate(startedOn) ? weekStartOf(startedOn) : null;
  const first = firstWeekTargetDays(full, startedOn, fixedWeekdays);
  if (firstWeek !== null && first !== full) out[firstWeek] = first;
  for (const a of adjusts) out[a.weekStart] = effectiveTargetDays(a.weekStart === firstWeek ? first : full, a.adjust);
  return out;
}

/**
 * Nuevo ajuste de la meta de la semana después de una edición (ADR 0018 §4), ya acotado: la meta del perfil
 * (acotada) más el resultado siempre queda entre 0 y 7. Así un −1 nunca se pierde contra +1 acumulados sobre 7.
 */
export function nextTargetAdjust(base: number, adjust: number, delta: number): number {
  const b = effectiveTargetDays(base, 0);
  const a = Number.isFinite(adjust) ? adjust : 0;
  const d = Number.isFinite(delta) ? delta : 0;
  // Primero se acota lo guardado (pudo quedar fuera de rango si cambiaste la meta del perfil); después el delta.
  const current = effectiveTargetDays(b, a) - b;
  return effectiveTargetDays(b, current + d) - b;
}

/**
 * Al replanificar: tus sesiones pendientes (de hoy en adelante) que quedaron con un BLOQUEO (por ejemplo, ese día
 * ahora estás fuera de casa) vuelven al motor (ADR 0018 §3). Si se conservaran, el plan nunca se podría guardar.
 * Lo pasado, lo hecho y lo del motor nunca se libera.
 */
export function releaseBlockedEdits(sessions: PlannedSession[], ctx: PlanContextV2): { kept: PlannedSession[]; released: PlannedSession[] } {
  const blocked = new Set<number>();
  for (const b of validatePlanV2(sessions, ctx).blocks) {
    for (const i of b.sessionIndexes ?? (b.sessionIndex !== undefined ? [b.sessionIndex] : [])) blocked.add(i);
  }
  const kept: PlannedSession[] = [];
  const released: PlannedSession[] = [];
  sessions.forEach((s, i) => {
    const release = blocked.has(i) && s.editedByUser === true && s.status === "pending" && s.date >= ctx.fromDate;
    (release ? released : kept).push(s);
  });
  return { kept, released };
}
