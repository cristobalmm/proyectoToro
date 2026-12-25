// Pedido de edición del plan (ADR 0018): validación de la entrada y decisiones puras del flujo, sin I/O.
import { isIsoDate, RULES, type EditError, type Intensity, type PlannedSession, type SessionStatus } from "@coach/core";

export type EditChanges = Partial<{ date: string; sportId: string; durationMin: number; intensity: Intensity; status: SessionStatus }>;
export type EditRequest =
  | { kind: "update"; sessionId: string; changes: EditChanges }
  | { kind: "remove"; sessionId: string; mode: "fewer" | "relocate" }
  /** done: ya la hiciste, fuera del plan (también hoy). */
  | { kind: "add"; session: { date: string; sportId: string; durationMin: number; intensity: Intensity }; done?: true };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INTENSITIES: Intensity[] = ["easy", "moderate", "hard"];
// "moved" es un estado heredado de v1: nunca se asigna al editar.
const STATUSES: SessionStatus[] = ["pending", "done", "skipped"];

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isDuration = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= RULES.maxSessionMinutes;
// El servidor además exige que sea uno de tus deportes.
const isSport = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 40;
const isIntensity = (x: unknown): x is Intensity => INTENSITIES.includes(x as Intensity);

/** Valida lo que llega del navegador y copia solo los campos conocidos. */
export function parseEditRequest(raw: unknown): { ok: true; value: EditRequest } | { ok: false } {
  const no = { ok: false } as const;
  if (!isRecord(raw)) return no;

  if (raw.kind === "update") {
    if (typeof raw.sessionId !== "string" || !UUID.test(raw.sessionId) || !isRecord(raw.changes)) return no;
    const c = raw.changes;
    const changes: EditChanges = {};
    if (c.date !== undefined) {
      if (!isIsoDate(c.date)) return no;
      changes.date = c.date;
    }
    if (c.sportId !== undefined) {
      if (!isSport(c.sportId)) return no;
      changes.sportId = c.sportId;
    }
    if (c.durationMin !== undefined) {
      if (!isDuration(c.durationMin)) return no;
      changes.durationMin = c.durationMin;
    }
    if (c.intensity !== undefined) {
      if (!isIntensity(c.intensity)) return no;
      changes.intensity = c.intensity;
    }
    if (c.status !== undefined) {
      if (!STATUSES.includes(c.status as SessionStatus)) return no;
      changes.status = c.status as SessionStatus;
    }
    if (Object.keys(changes).length === 0) return no;
    return { ok: true, value: { kind: "update", sessionId: raw.sessionId, changes } };
  }

  if (raw.kind === "remove") {
    if (typeof raw.sessionId !== "string" || !UUID.test(raw.sessionId)) return no;
    if (raw.mode !== "fewer" && raw.mode !== "relocate") return no;
    return { ok: true, value: { kind: "remove", sessionId: raw.sessionId, mode: raw.mode } };
  }

  if (raw.kind === "add") {
    const x = raw.session;
    if (!isRecord(x) || !isIsoDate(x.date) || !isSport(x.sportId) || !isDuration(x.durationMin) || !isIntensity(x.intensity)) return no;
    if (raw.done !== undefined && raw.done !== true) return no;
    return {
      ok: true,
      value: {
        kind: "add",
        session: { date: x.date, sportId: x.sportId, durationMin: x.durationMin, intensity: x.intensity },
        ...(raw.done ? { done: true as const } : {}),
      },
    };
  }
  return no;
}

/** Por qué no se pudo aplicar la edición, en palabras. */
export function editErrorMessage(e: EditError): string {
  switch (e) {
    case "index_out_of_range":
    case "not_editable":
      return "Esa sesión ya no está en tu plan. Cierra y revisa tu plan actualizado.";
    case "outside_week":
      return "Ese día no es de la semana de este plan.";
    case "crosses_today":
      return "Una sesión pasada no se puede mover a un día que no ha pasado, ni al revés.";
    case "invalid_status":
      return "Ese estado no calza con el día: lo hecho u omitido ya pasó, y lo pendiente es de hoy en adelante.";
    case "not_removable":
      return "Solo puedes quitar sesiones pendientes de hoy en adelante. Si no la hiciste, márcala como no hecha.";
  }
}

const OWNED = ["date", "sportId", "durationMin", "intensity"] as const;
export type LogField = (typeof OWNED)[number];
export type LogDirective = { log: "write"; logFields: LogField[] } | { log: "clear" };

/**
 * Qué hacer con el registro por toque de una sesión al editarla (lo ejecuta edit_week_plan):
 * - write: quedó hecha y antes no lo estaba (todos los campos), o la corregiste (solo los campos que cambiaron:
 *   así no se pierde la duración real que registraste si solo corriges el día o el deporte);
 * - clear: estaba hecha y ya no;
 * - undefined: no se toca (una hecha que no cambió conserva lo que registraste con detalle).
 */
export function logDirective(before: PlannedSession | undefined, after: PlannedSession): LogDirective | undefined {
  const wasDone = before?.status === "done";
  if (after.status === "done") {
    if (!before || !wasDone) return { log: "write", logFields: [...OWNED] };
    const changed = OWNED.filter((k) => before[k] !== after[k]);
    return changed.length ? { log: "write", logFields: changed } : undefined;
  }
  return wasDone ? { log: "clear" } : undefined;
}

/**
 * ¿Hay que volver a armar las sesiones del motor desde hoy? Solo si cambiaron los hechos (editaste un día pasado)
 * o pediste "reubícala". En los demás casos no se mueven tus otras sesiones (un cambio chico no rehace la semana).
 */
export function needsRegenerate(req: EditRequest, original: PlannedSession | undefined, today: string): boolean {
  if (req.kind === "remove") return req.mode === "relocate";
  if (req.kind === "add") return req.session.date < today;
  return original !== undefined && original.date < today;
}
