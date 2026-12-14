// Filas de ejercicios del gimnasio en el formulario (ADR 0019, paso 5): de lo escrito a filas validadas.
// La validación de fondo es la de core (`validateGymRows`, la misma que la base); aquí solo se leen los textos.
import { cleanGymName, GYM_LIMITS, validateGymRows, type GymIssue, type GymRow } from "@coach/core";

/** Una fila tal como se escribe (todo texto, kg con coma o punto). `key` solo identifica la fila en pantalla. */
export type GymDraft = { exercise: string; sets: string; reps: string; kg: string; key?: string };
export type GymDraftErrors = Partial<Record<"exercise" | "sets" | "reps" | "kg", string>>;

let seq = 0;
const newKey = () => `g${++seq}`;

export type GymParse =
  | { ok: true; rows: GymRow[] }
  | { ok: false; errors: (GymDraftErrors | null)[]; formError?: string };

export const emptyDraft = (): GymDraft => ({ exercise: "", sets: "", reps: "", kg: "", key: newKey() });
/** Copia de una fila (para "Repetir última fila") con su propia identidad. */
export const copyDraft = (d: GymDraft): GymDraft => ({ ...d, key: newKey() });

/** Fila guardada → texto del formulario (kg con coma decimal, vacío si es peso corporal). */
export function draftOf(r: GymRow): GymDraft {
  return {
    exercise: r.exercise,
    sets: String(r.sets),
    reps: String(r.reps),
    kg: r.kg === null ? "" : String(r.kg).replace(".", ","),
    key: newKey(),
  };
}

/** Una fila sin nada escrito no cuenta (apretaste "Agregar" y no la llenaste). */
export const isBlankDraft = (d: GymDraft) => !d.exercise.trim() && !d.sets.trim() && !d.reps.trim() && !d.kg.trim();

const INT = /^\d+$/;
const DEC = /^\d+(?:[.,]\d+)?$/;

const MESSAGES: Record<Exclude<GymIssue["code"], "too_many_rows">, [keyof GymDraftErrors, string]> = {
  name_empty: ["exercise", "Escribe el ejercicio."],
  name_too_long: ["exercise", `Máximo ${GYM_LIMITS.MAX_NAME} caracteres.`],
  sets_range: ["sets", `Series: un número entero de 1 a ${GYM_LIMITS.MAX_SETS}.`],
  reps_range: ["reps", `Repeticiones: un número entero de 1 a ${GYM_LIMITS.MAX_REPS}.`],
  kg_range: ["kg", `Peso: más de 0 y hasta ${GYM_LIMITS.MAX_KG} kg, o vacío si es peso corporal.`],
  kg_step: ["kg", "Peso en pasos de 0,5 kg (ej.: 22,5)."],
};

/**
 * Lee las filas del formulario. Las filas en blanco se ignoran; el resto se valida como en la base.
 * `errors` tiene un lugar por fila escrita (null si está bien), en el mismo orden que `drafts`.
 */
export function parseGymDrafts(drafts: GymDraft[]): GymParse {
  const errors: (GymDraftErrors | null)[] = drafts.map(() => null);
  const add = (i: number, field: keyof GymDraftErrors, msg: string) => {
    errors[i] = { ...errors[i], [field]: errors[i]?.[field] ?? msg };
  };

  const filled: number[] = [];
  const rows: GymRow[] = [];
  drafts.forEach((d, i) => {
    if (isBlankDraft(d)) return;
    const sets = d.sets.trim();
    const reps = d.reps.trim();
    const kg = d.kg.trim();
    // Texto que no es número: mismo mensaje que el rango (NaN no pasa la validación de core).
    rows.push({
      exercise: cleanGymName(d.exercise),
      sets: INT.test(sets) ? Number(sets) : Number.NaN,
      reps: INT.test(reps) ? Number(reps) : Number.NaN,
      kg: kg === "" ? null : DEC.test(kg) ? Number(kg.replace(",", ".")) : Number.NaN,
    });
    filled.push(i);
  });

  let formError: string | undefined;
  for (const issue of validateGymRows(rows)) {
    if (issue.code === "too_many_rows") {
      formError = `Máximo ${GYM_LIMITS.MAX_ROWS} ejercicios por sesión.`;
      continue;
    }
    const [field, msg] = MESSAGES[issue.code];
    add(filled[issue.row]!, field, msg);
  }
  if (formError || errors.some((e) => e !== null)) return { ok: false, errors, ...(formError ? { formError } : {}) };
  return { ok: true, rows };
}

/** Lee las filas que manda el formulario (JSON en un campo oculto); cualquier forma rara es null. */
export function draftsFromForm(raw: FormDataEntryValue | null): GymDraft[] | null {
  if (typeof raw !== "string") return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(v) || v.length > 100) return null;
  const out: GymDraft[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string).slice(0, 200) : null);
    const d = { exercise: s("exercise"), sets: s("sets"), reps: s("reps"), kg: s("kg") };
    if (d.exercise === null || d.sets === null || d.reps === null || d.kg === null) return null;
    out.push(d as GymDraft);
  }
  return out;
}

export type ExercisesToSend =
  | { kind: "skip" }
  | { kind: "send"; rows: GymRow[] }
  | { kind: "invalid"; gym?: { errors: (GymDraftErrors | null)[]; formError?: string }; formError?: string };

/**
 * Qué mandar en `p_exercises` (migración 0021): null conserva lo guardado, una lista lo reemplaza, [] lo borra.
 * - Otro deporte, o la hoja no mostró las filas (no se pudieron cargar): no se manda nada → la base conserva.
 * - Hay filas: se mandan. Sin filas: solo se manda [] si antes había (las quitaste); si no, la llamada es la de
 *   siempre (así registrar solo el tiempo funciona aunque falte la migración).
 * - Un campo de filas ilegible nunca se toma como "sin filas": borraría tus ejercicios.
 */
export function exercisesToSend(input: { sportId: string; raw: FormDataEntryValue | null; hadExercises: boolean }): ExercisesToSend {
  if (input.sportId !== "gym" || input.raw === null) return { kind: "skip" };
  const drafts = draftsFromForm(input.raw);
  if (drafts === null) return { kind: "invalid", formError: "Solicitud inválida. Recarga la página e inténtalo de nuevo." };
  const gym = parseGymDrafts(drafts);
  if (!gym.ok) return { kind: "invalid", gym };
  if (gym.rows.length === 0 && !input.hadExercises) return { kind: "skip" };
  return { kind: "send", rows: gym.rows };
}

/** Fila leída de `log_exercises` con su registro (join a `session_logs`). */
export type GymWeekRow = {
  logId: string;
  position: number;
  date: string;
  sessionId: string | null;
  source: string;
  exercise: string;
  sets: number;
  reps: number;
  kg: number | string | null;
};

export type GymWeek =
  /** Falta la tabla (migración 0021 sin correr): el formulario de ejercicios no se muestra. */
  | { state: "off" }
  /** No se pudo leer o vino cortada: no se deja tocar lo guardado (guardar podría borrar filas). */
  | { state: "unavailable" }
  | { state: "ok"; bySession: Map<string, GymRow[]> };

/** Códigos de "esa tabla no existe" (Postgres y PostgREST). */
const MISSING_TABLE = new Set(["42P01", "PGRST205"]);

/**
 * Ejercicios de esta semana por sesión, en orden (fecha, registro, posición). Solo registros por toque de una sesión.
 * Una lista que llegó al límite se trata como no disponible: una lista cortada, al guardar, borraría filas.
 */
export function gymWeekBySession(rows: GymWeekRow[] | null, error: { code?: string } | null, limit: number): GymWeek {
  if (error) return MISSING_TABLE.has(error.code ?? "") ? { state: "off" } : { state: "unavailable" };
  if (!rows || rows.length >= limit) return { state: "unavailable" };
  const sorted = rows
    .filter((r) => r.source === "tap" && r.sessionId)
    .sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : a.logId < b.logId ? -1 : a.logId > b.logId ? 1 : a.position - b.position,
    );
  const bySession = new Map<string, GymRow[]>();
  for (const r of sorted) {
    const row: GymRow = { exercise: r.exercise, sets: r.sets, reps: r.reps, kg: r.kg === null ? null : Number(r.kg) };
    bySession.set(r.sessionId!, [...(bySession.get(r.sessionId!) ?? []), row]);
  }
  return { state: "ok", bySession };
}
