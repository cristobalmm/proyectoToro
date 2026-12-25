// Reglas de la pantalla de edición (ADR 0018), puras: qué se puede elegir en cada caso.
// Las mismas reglas las aplica el core (applyPlanEdit) en el servidor: esto solo evita ofrecer lo imposible.
import { datesOfWeek, type PlannedSession, type SessionChanges } from "@coach/core";
import { weekdayNameEs } from "./dates";
import type { SessionView } from "./today-model";

/**
 * Días a los que se puede mover una sesión: no se cruza "hoy" (lo pasado sigue en el pasado). Una sesión de hoy
 * ya hecha u omitida se queda hoy: moverla al futuro la dejaría pendiente y borraría lo que registraste.
 */
export function dayOptions(sessionDate: string, today: string, weekStart: string, status: PlannedSession["status"] = "pending"): string[] {
  if (sessionDate === today && status !== "pending") return [today];
  const week = datesOfWeek(weekStart);
  return sessionDate < today ? week.filter((d) => d < today) : week.filter((d) => d >= today);
}

/** Estado con que parte la hoja: el de la sesión si calza con su día; si no (pendiente de un día pasado), ninguno. */
export function initialStatus(s: Pick<PlannedSession, "date" | "status">, today: string): PlannedSession["status"] | null {
  return statusOptions(s.date, today).includes(s.status) ? s.status : null;
}

export type EditFormValues = {
  date: string;
  sportId: string;
  durationMin: number;
  intensity: PlannedSession["intensity"];
  /** null: aún no elegiste (una pendiente de un día pasado). */
  status: PlannedSession["status"] | null;
};
export type BuiltRequest =
  | { kind: "update"; sessionId: string; changes: SessionChanges }
  | { kind: "add"; session: Pick<PlannedSession, "date" | "sportId" | "durationMin" | "intensity"> };

/**
 * El pedido para el servidor (editPlan) a partir de lo que elegiste, con `override` encima (una alternativa).
 * Nunca elige un estado por ti: si el día ya pasó y no marcaste si la hiciste, no se guarda (`pick_status`).
 */
export function buildEditRequest(input: {
  session?: Pick<PlannedSession, "date" | "sportId" | "durationMin" | "intensity" | "status"> & { id: string };
  values: EditFormValues;
  today: string;
  override?: SessionChanges;
}): { ok: true; request: BuiltRequest } | { ok: false; error: "pick_status" | "no_changes" } {
  const v = { ...input.values, ...input.override };
  const { session, today } = input;
  if (!session) {
    return { ok: true, request: { kind: "add", session: { date: v.date, sportId: v.sportId, durationMin: v.durationMin, intensity: v.intensity } } };
  }
  const options = statusOptions(v.date, today);
  // Un día futuro solo admite "pendiente"; si hay que elegir, tiene que ser algo que elegiste.
  const status = options.length === 1 ? options[0]! : v.status;
  if (!status || !options.includes(status)) return { ok: false, error: "pick_status" };

  const changes: SessionChanges = {};
  if (v.date !== session.date) changes.date = v.date;
  if (v.sportId !== session.sportId) changes.sportId = v.sportId;
  if (v.durationMin !== session.durationMin) changes.durationMin = v.durationMin;
  if (v.intensity !== session.intensity) changes.intensity = v.intensity;
  if (status !== session.status) changes.status = status;
  if (Object.keys(changes).length === 0) return { ok: false, error: "no_changes" };
  return { ok: true, request: { kind: "update", sessionId: session.id, changes } };
}

export type LogStep = {
  /** La sesión tal como la muestra el formulario de registro (id vacío si todavía no existe). */
  session: SessionView;
  /** Lo que hay que cambiar en el plan junto con el registro; null si basta con registrar. */
  request: BuiltRequest | null;
};

/**
 * "La hice" siempre pasa por el formulario de registro (ADR 0027). Aquí se arma ese paso: lo que muestra y qué cambia
 * en el plan. Los minutos y la intensidad que anotas son del registro: no cambian lo planificado.
 */
export function buildLogStep(input: {
  session?: SessionView;
  values: Pick<EditFormValues, "date" | "sportId" | "durationMin" | "intensity">;
  sportName: string;
  today: string;
}): LogStep {
  const { session, values: v, sportName, today } = input;
  if (!session) {
    const { date, sportId, durationMin, intensity } = v;
    return {
      session: {
        id: "", date, sportId, sportName, durationMin, intensity, doneSportId: sportId, status: "pending",
        title: `${sportName}, ${durationMin} min`, editedByUser: true, why: [], slot: null, planBLine: null,
      },
      request: { kind: "add", session: { date, sportId, durationMin, intensity } },
    };
  }
  const moved = v.date !== session.date;
  // Al cambiar de día, el plan B se recalcula y puede desaparecer: si lo que hiciste fue el plan B, ese pasa a ser el
  // deporte de la sesión (es lo que de verdad hiciste).
  const didAlt = moved && v.sportId === session.sportId && session.status === "done" && session.doneSportId === session.alt?.sportId;
  const sportId = didAlt ? session.alt!.sportId : v.sportId;
  const newSport = sportId !== session.sportId;

  const { alt, logged, ...rest } = session;
  const keepAlt = !moved && !newSport;
  // Con otro deporte, la distancia o los ejercicios de antes ya no corresponden; el tiempo sí.
  const keepLog = keepAlt || sportId === session.doneSportId;
  const shownLog = keepLog ? logged : logged && { durationMin: logged.durationMin };
  const changes: SessionChanges = {
    ...(moved ? { date: v.date } : {}),
    ...(newSport ? { sportId } : {}),
    ...(session.status !== "done" ? { status: "done" as const } : {}),
  };
  // Hoy, sin más cambios, basta con registrar (igual que "Lo hice" en la tarjeta). Un día pasado que pasa a hecho sí
  // edita el plan: cambian los hechos y el motor rearma lo que queda (ADR 0018 §1).
  const planChanges = moved || newSport || (session.date < today && session.status !== "done");
  return {
    session: {
      ...rest,
      date: v.date,
      sportId,
      sportName: didAlt ? alt!.sportName : sportName,
      doneSportId: newSport ? sportId : session.doneSportId,
      durationMin: v.durationMin,
      intensity: v.intensity,
      ...(keepAlt && alt ? { alt } : {}),
      ...(shownLog ? { logged: shownLog } : {}),
    },
    request: planChanges ? { kind: "update", sessionId: session.id, changes } : null,
  };
}

/** De las sesiones candidatas, la única que no tenía ya su registro (`others`); si no hay o hay duda, null. */
export function pickLogged(candidates: { id: string; logIds: string[] }[], others: string[]): string | null {
  const mine = candidates.filter((c) => !c.logIds.some((l) => others.includes(l)));
  return mine.length === 1 ? mine[0]!.id : null;
}

const daysText = (n: number) => (n === 1 ? "1 día" : `${n} días`);

/** Qué pasa con la meta al agregar desde hoy (igual que el core: cuenta días, entre 0 y 7). */
export function addGoalText({ dayCounts, weekTargetDays }: { dayCounts: boolean; weekTargetDays: number }): string {
  if (dayCounts) return `Ese día ya cuenta para tu meta: la meta de esta semana no cambia (${daysText(weekTargetDays)}).`;
  if (weekTargetDays >= 7) return "Tu meta de esta semana ya está en 7 días: no sube más.";
  return `Es una sesión extra: tu meta de esta semana sube de ${weekTargetDays} a ${daysText(weekTargetDays + 1)}.`;
}

/** Qué pasa con la meta al quitar con "un día menos" (solo baja si ese día queda libre). */
export function removeGoalText({ otherCounts, weekTargetDays }: { otherCounts: boolean; weekTargetDays: number }): string {
  if (otherCounts) return "Ese día tiene otra sesión, así que sigue contando: tu meta no cambia.";
  if (weekTargetDays <= 0) return "Tu meta de esta semana ya está en 0 días.";
  return `Tu meta de esta semana baja de ${weekTargetDays} a ${daysText(weekTargetDays - 1)}. Tu meta habitual no cambia.`;
}

/** Estados posibles según el día: lo hecho u omitido ya pasó (o es hoy); lo pendiente es de hoy en adelante. */
export function statusOptions(date: string, today: string): PlannedSession["status"][] {
  if (date < today) return ["done", "skipped"];
  if (date === today) return ["pending", "done", "skipped"];
  return ["pending"];
}

/** Solo se quitan sesiones pendientes de hoy en adelante (lo pasado se marca como no hecho). */
export function canRemove(s: Pick<PlannedSession, "date" | "status">, today: string): boolean {
  return s.status === "pending" && s.date >= today;
}

const INTENSITY_WORD = { easy: "suave", moderate: "moderada", hard: "exigente" } as const;

/** "Hacerla moderada", "Dejarla en 49 min", "Moverla al jueves 10". */
export function alternativeLabel(changes: SessionChanges | null | undefined): string | null {
  if (!changes) return null;
  const parts: string[] = [];
  if (changes.intensity) parts.push(`hacerla ${INTENSITY_WORD[changes.intensity]}`);
  if (changes.durationMin !== undefined) parts.push(`dejarla en ${changes.durationMin} min`);
  if (changes.date) parts.push(`moverla al ${weekdayNameEs(changes.date)} ${Number(changes.date.slice(8, 10))}`);
  if (parts.length === 0) return null;
  const text = parts.join(" y ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
