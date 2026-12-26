// Borrador de "Arma tu semana": lo que cambiaste y aún no guardas, en este teléfono, para que no se pierda al salir
// de Ajustes o si iPhone cierra la app (UX-2). Puro: el formulario lee y escribe localStorage.

import type { DayPart, Experience, RoutineSession } from "@coach/core";

export type SetupValues = {
  /** Cómo parte (ADR 0045); null: sin responder. */
  experience: Experience | null;
  targetDays: number;
  focus: string | null;
  /** Minutos por deporte; null (o ausente) si no está marcado. */
  durations: Record<string, number | null>;
  /** "día_franja", p. ej. "0_morning". */
  slots: string[];
  /** Tu plan fijo, "día_franja_deporte" (ADR 0047); null: la app arma la semana. */
  routine: string[] | null;
};

const VERSION = 1;
const SLOT = /^[0-6]_(morning|afternoon|evening)$/;

const ROUTINE = /^([0-6])_(morning|afternoon|evening)_(.+)$/;
export const routineKey = (r: RoutineSession) => `${r.weekday}_${r.part}_${r.sportId}`;
export function routineFromKeys(keys: string[]): RoutineSession[] {
  return keys.flatMap((k) => {
    const m = ROUTINE.exec(k);
    return m ? [{ weekday: Number(m[1]), part: m[2] as DayPart, sportId: m[3]! }] : [];
  });
}
const sameRoutine = (a: string[] | null, b: string[] | null) =>
  a === null || b === null ? a === b : [...a].sort().join() === [...b].sort().join();

/** Una clave por cuenta: si otra persona entra en este teléfono, la app no le muestra tu borrador. */
export const draftKey = (userId: string) => `ajustes-sin-guardar-${userId}`;

export function sameSetup(a: SetupValues, b: SetupValues): boolean {
  const sports = new Set([...Object.keys(a.durations), ...Object.keys(b.durations)]);
  const slots = new Set([...a.slots, ...b.slots]);
  return (
    a.experience === b.experience &&
    a.targetDays === b.targetDays &&
    a.focus === b.focus &&
    sameRoutine(a.routine, b.routine) &&
    [...sports].every((id) => (a.durations[id] ?? null) === (b.durations[id] ?? null)) &&
    slots.size === new Set(a.slots).size &&
    slots.size === new Set(b.slots).size
  );
}

/** `base` es lo guardado cuando lo cambiaste; `submitted`, que tocaste Guardar y aún no se sabe si resultó. */
export function serializeDraft(base: SetupValues, values: SetupValues, submitted = false): string {
  return JSON.stringify({ v: VERSION, base, values, submitted });
}

/**
 * Lo que hay que mostrar al volver, o null si no hay nada sin guardar. Solo aplica lo que TÚ cambiaste sobre lo
 * guardado ahora: si algo cambió por otro lado (p. ej. aceptaste subir la meta en Inicio), se conservan las dos cosas.
 */
export function restoreDraft(raw: string | null, saved: SetupValues, sportIds: string[]): SetupValues | null {
  const draft = parse(raw, sportIds);
  if (!draft) return null;
  const { base, values, submitted } = draft;
  // Lo enviaste y lo guardado ya no es lo de antes: se guardó.
  if (submitted && !sameSetup(base, saved)) return null;

  const durations: SetupValues["durations"] = {};
  for (const id of sportIds) {
    const mine = values.durations[id] ?? null;
    durations[id] = mine !== (base.durations[id] ?? null) ? mine : (saved.durations[id] ?? null);
  }
  const had = new Set(base.slots);
  const mine = new Set(values.slots);
  const now = new Set(saved.slots);
  for (const key of new Set([...had, ...mine])) {
    if (had.has(key) === mine.has(key)) continue;
    if (mine.has(key)) now.add(key);
    else now.delete(key);
  }
  const routine = sameRoutine(values.routine, base.routine) ? saved.routine : values.routine;
  const focus = values.focus !== base.focus ? values.focus : saved.focus;
  const merged: SetupValues = {
    experience: values.experience !== base.experience ? values.experience : saved.experience,
    targetDays: values.targetDays !== base.targetDays ? values.targetDays : saved.targetDays,
    focus: focus !== null && durations[focus] != null ? focus : null,
    durations,
    slots: [...now],
    // Solo deportes marcados: uno que ya no está no puede quedar en tu plan.
    routine: routine && routine.filter((k) => routineFromKeys([k]).some((r) => durations[r.sportId] != null)),
  };
  return sameSetup(merged, saved) ? null : merged;
}

/** Lo leído de localStorage puede venir de otra versión o estar alterado: se revisa todo lo que se usa. */
function parse(raw: string | null, sportIds: string[]): { base: SetupValues; values: SetupValues; submitted: boolean } | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as { v?: unknown; base?: unknown; values?: unknown; submitted?: unknown } | null;
    if (!d || d.v !== VERSION) return null;
    const base = readValues(d.base, sportIds);
    const values = readValues(d.values, sportIds);
    return base && values ? { base, values, submitted: d.submitted === true } : null;
  } catch {
    return null;
  }
}

function readValues(x: unknown, sportIds: string[]): SetupValues | null {
  if (!x || typeof x !== "object") return null;
  const { experience, targetDays, focus, durations, slots, routine } = x as Record<string, unknown>;
  if (!Number.isInteger(targetDays) || (targetDays as number) < 0 || (targetDays as number) > 7) return null;
  if (!durations || typeof durations !== "object" || !Array.isArray(slots)) return null;
  const minutes = durations as Record<string, unknown>;
  return {
    experience: experience === "beginner" || experience === "regular" ? experience : null,
    targetDays: targetDays as number,
    focus: typeof focus === "string" && sportIds.includes(focus) ? focus : null,
    durations: Object.fromEntries(
      sportIds.map((id) => {
        const n = minutes[id];
        return [id, typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 300 ? n : null];
      }),
    ),
    slots: slots.filter((s): s is string => typeof s === "string" && SLOT.test(s)),
    routine: Array.isArray(routine) ? routine.filter((k): k is string => typeof k === "string" && ROUTINE.test(k)) : null,
  };
}
