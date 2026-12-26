import "server-only";
import {
  adaptCheck,
  addDays,
  applyCalendar,
  applyOverrides,
  dayContexts,
  easeAfterHard,
  datesOfWeek,
  effectiveTargetDays,
  firstWeekTargetDays,
  isStarting,
  releaseBlockedEdits,
  unacceptedWarnings,
  buildPlanContextV2,
  generateWeek,
  getConstraints,
  MUSCLE_DAYS,
  plannedWeekLoad,
  RULES,
  validatePlanV2,
  weekStartOf,
  type AvailabilitySlot,
  type EventCategory,
  type Intensity,
  type PlannedSession,
  type Purpose,
  type Experience,
  type AdaptReason,
} from "@coach/core";
import { toDayEvent, zonedToInstant } from "@/lib/calendar/local";
import { adaptNote, easeNote } from "@/lib/plan/adapt-note";
import { enginePendingDates, keptOnReplan, releasedNote, type GymLog, type StoredLog, type StoredSession } from "@/lib/plan/edit-flow";
import { dateIn, startedOnOf } from "@/lib/plan/dates";
import { toEngineOverrides, type StoredRow } from "@/lib/plan/day-adjust";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseReasons } from "./reason-text";
import { routineOf, weekdaysOf } from "./routine";

export type Admin = ReturnType<typeof createAdminClient>;
/**
 * Lo que hizo `ensureWeekPlan` en ESTA llamada (lo usa el aviso de la mañana):
 * - "created": creó el plan de la semana;
 * - "changed": rehízo el plan y las sesiones desde hoy cambiaron (o se reemplazó una sesión tuya);
 * - "same": no hizo nada, o lo rehízo y quedó igual.
 */
export type EnsureOutcome = "created" | "changed" | "same";
type Trigger = "initial" | "setup_changed" | "calendar_changed" | "daily_adapt";
export type { StoredLog, StoredSession } from "@/lib/plan/edit-flow";

/**
 * Deja listo el plan de la semana:
 * - si no existe, lo crea;
 * - si el calendario cambió después de crearlo (`profiles.calendar_changed_at`), lo rehace desde hoy;
 * - si no, se adapta día a día (ADR 0017 §4): como máximo una vez al día, si desde la última versión faltaste
 *   a una sesión, quedó una sin marcar o entrenaste un día fuera del plan, rehace lo que queda de la semana (`adaptCheck`, core).
 * Si rehacerlo falla, se registra y se mantiene el plan anterior; se vuelve a intentar en la próxima carga.
 */
export async function ensureWeekPlan(userId: string, today: string): Promise<EnsureOutcome> {
  const admin = createAdminClient();
  const weekStart = weekStartOf(today);
  const [planRes, profileRes] = await Promise.all([
    admin
      .from("weekly_plans")
      .select("id, created_at, planned_sessions(date, sport_id, duration_min, intensity, status)")
      .eq("user_id", userId)
      .eq("week_start", weekStart)
      .eq("is_current", true)
      .maybeSingle(),
    admin.from("profiles").select("calendar_changed_at, timezone").eq("id", userId).single(),
  ]);
  if (planRes.error) throw planRes.error;
  if (profileRes.error) throw profileRes.error;

  const plan = planRes.data;
  if (!plan) {
    await withRetry(() => createPlanVersion(admin, userId, today, "initial", true));
    return "created";
  }
  const changedAt = profileRes.data.calendar_changed_at as string | null;
  if (changedAt && new Date(changedAt) > new Date(plan.created_at as string)) {
    try {
      return outcomeOf(await withRetry(() => createPlanVersion(admin, userId, today, "calendar_changed", false)));
    } catch (e) {
      console.error("[plan] no se pudo replanificar por cambios del calendario; se mantiene el plan anterior", e instanceof Error ? e.message : e);
      return "same";
    }
  }

  // Adaptación diaria: solo mira lo que pasó entre el día en que se hizo el plan (en tu hora) y ayer.
  const planDay = dateIn(profileRes.data.timezone as string | null, plan.created_at as string);
  if (planDay >= today) return "same";
  const logsRes = await admin
    .from("session_logs")
    .select("date")
    .eq("user_id", userId)
    .gte("date", planDay)
    .lt("date", today)
    .gt("duration_min", 0)
    .lte("duration_min", 600);
  if (logsRes.error) throw logsRes.error;
  const sessions = (plan.planned_sessions ?? []).map((s: Record<string, unknown>) => ({
    date: s.date as string,
    sportId: s.sport_id as string,
    durationMin: s.duration_min as number,
    intensity: s.intensity as PlannedSession["intensity"],
    status: s.status as PlannedSession["status"],
  }));
  const check = adaptCheck({ planDay, today, weekStart, sessions, trainedDates: (logsRes.data ?? []).map((l) => l.date as string) });
  if (!check.adapt) return "same";
  try {
    return outcomeOf(await withRetry(() =>
      createPlanVersion(admin, userId, today, "daily_adapt", false, {
        reasons: check.reasons,
        // Si otra pestaña (o un ajuste) ya rehízo el plan hoy, no se adapta otra vez: como máximo una vez al día.
        stillNeeded: (createdAt, tz) => dateIn(tz, createdAt) < today,
      }),
    ));
  } catch (e) {
    console.error("[plan] no se pudo adaptar el plan; se mantiene el anterior", e instanceof Error ? e.message : e);
    return "same";
  }
}

/** "skipped": no se guardó nada (ya no hacía falta); "same": se guardó igual; "changed": cambió desde hoy. */
type SaveResult = "skipped" | "same" | "changed";
const outcomeOf = (r: SaveResult): EnsureOutcome => (r === "changed" ? "changed" : "same");

/** Rehace el plan desde hoy (cambió la configuración o el calendario). Conserva el pasado. */
export async function replanWeek(userId: string, today: string, trigger: Exclude<Trigger, "initial"> = "setup_changed"): Promise<void> {
  const admin = createAdminClient();
  await withRetry(() => createPlanVersion(admin, userId, today, trigger, false));
}

/**
 * Registraste una sesión que pudo ser exigente (de esta semana o de la anterior): si pesa más que lo planificado, baja
 * lo que viene (`easeAfterHard`, core; ADR 0036). Devuelve el id de la sesión registrada: cambia si quedó otra versión.
 * Si falla, tu registro ya quedó guardado: se anota y se mantiene el plan.
 */
export async function easeAfterLog(userId: string, today: string, sessionId: string): Promise<string> {
  try {
    const admin = createAdminClient();
    const { data: log } = await admin
      .from("session_logs")
      .select("id")
      .eq("user_id", userId)
      .eq("planned_session_id", sessionId)
      .eq("source", "tap")
      .maybeSingle();
    // Primero lo que estaba por adaptarse (calendario, días anteriores): la versión de ahora lo daría por visto.
    await ensureWeekPlan(userId, today);
    await withRetry(() => saveEased(admin, userId, today));
    if (!log) return sessionId;
    const { data } = await admin.from("session_logs").select("planned_session_id").eq("id", log.id).maybeSingle();
    return (data?.planned_session_id as string | null) ?? sessionId;
  } catch (e) {
    console.error("[plan] no se pudo bajar la intensidad tras un registro exigente", e instanceof Error ? e.message : e);
    return sessionId;
  }
}

async function saveEased(admin: Admin, userId: string, today: string): Promise<void> {
  const w = await loadWeek(admin, userId, today);
  const eased = w.plan ? easeAfterHard(w.currentSessions, w.context) : null;
  if (!eased) return;
  if (unsavableReason(eased, w) !== null) {
    // El plan tenía además otra advertencia: no basta con bajar la intensidad, lo rearma el motor.
    await createPlanVersion(admin, userId, today, "daily_adapt", false, {
      note: "Reacomodé lo que queda de la semana porque registraste una sesión exigente.",
    });
    return;
  }
  const { error } = await admin.rpc("save_week_plan", {
    p_user: userId,
    p_week_start: w.weekStart,
    p_target_minutes: w.legacyMinutesGoal,
    p_target_load: plannedWeekLoad(eased, today),
    p_rationale: `${easeNote(eased.filter((s, i) => s !== w.currentSessions[i]).map((s) => s.date))} El resto del plan se mantiene.`,
    p_sessions: eased,
    p_trigger: "daily_adapt",
    p_expected_plan: w.plan!.id,
    p_only_if_missing: false,
  });
  if (error) throw error;
}

/** Si el plan cambió entre la lectura y el guardado (otra pestaña, un check-in), reintenta con datos frescos. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const changed = e instanceof Object && "message" in e && String(e.message).includes("plan_changed");
      if (!changed || i >= attempts) throw e;
    }
  }
}

/** Ejercicios agrupados por registro, con su fecha. */
function gymByLog(rows: Record<string, unknown>[]): GymLog[] {
  const byLog = new Map<string, GymLog>();
  for (const r of rows) {
    const joined = r.session_logs as { date: string } | { date: string }[] | null;
    const date = (Array.isArray(joined) ? joined[0] : joined)?.date;
    if (!date) continue;
    const entry = byLog.get(r.log_id as string) ?? { logId: r.log_id as string, date, rows: [] };
    entry.rows.push({ exercise: r.exercise as string, sets: r.sets as number, reps: r.reps as number, kg: r.kg === null ? null : Number(r.kg) });
    byLog.set(r.log_id as string, entry);
  }
  return [...byLog.values()];
}

/** Todo lo que hace falta para planificar o editar la semana de hoy (una sola lectura). */
export type WeekState = Awaited<ReturnType<typeof loadWeek>>;

/**
 * Lee una semana: plan vigente, perfil, deportes, historial, calendario y ajustes (ADR 0012–0018). Por defecto, la de
 * hoy; con la anterior (corregir lo que pasó, ADR 0035) todos sus días ya pasaron, así que el motor no agrega nada.
 */
export async function loadWeek(admin: Admin, userId: string, today: string, weekStart: string = weekStartOf(today)) {
  // 30 días antes de hoy: para el máximo reciente por deporte (tope de cada sesión, F24) y la exigente del domingo.
  const historyFrom = addDays(weekStart < weekStartOf(today) ? weekStart : today, -30);

  const profileRes = await admin
    .from("profiles")
    .select("timezone, target_days_per_week, focus_sport_id, weekly_minutes_goal, setup_completed_at")
    .eq("id", userId)
    .single();
  if (profileRes.error) throw profileRes.error;
  const tz: string = profileRes.data.timezone || "America/Santiago";
  // Eventos que tocan la semana (más el lunes siguiente: un examen ahí deja el domingo sin intensidad).
  const calFrom = zonedToInstant(weekStart, 0, tz).toISOString();
  const calTo = zonedToInstant(addDays(weekStart, 8), 0, tz).toISOString();

  const [sportsRes, slotsRes, logsRes, currentRes, prevRes, catalogRes, eventsRes, overridesRes, gymRes, experienceRes, routineRes] = await Promise.all([
    admin.from("user_sports").select("sport_id, typical_duration_min, preference").eq("user_id", userId),
    admin.from("availability").select("weekday, start_time, end_time").eq("user_id", userId),
    admin
      .from("session_logs")
      .select("id, date, sport_id, duration_min, rpe, intensity, planned_session_id, source")
      .eq("user_id", userId)
      .gte("date", historyFrom)
      .lt("date", addDays(weekStart, 7)),
    admin
      .from("weekly_plans")
      .select("id, created_at, target_days_adjust, planned_sessions(id, date, sport_id, duration_min, intensity, status, purpose, reasons, alt_sport_id, alt_duration_min, edited_by_user)")
      .eq("user_id", userId)
      .eq("week_start", weekStart)
      .eq("is_current", true)
      .maybeSingle(),
    // Plan vigente de la semana anterior: si el domingo hiciste una exigente, el lunes no va otra.
    admin
      .from("weekly_plans")
      .select("planned_sessions(date, sport_id, duration_min, intensity, status)")
      .eq("user_id", userId)
      .eq("week_start", addDays(weekStart, -7))
      .eq("is_current", true)
      .maybeSingle(),
    admin.from("sports").select("id, name, requirements"),
    admin
      .from("calendar_events")
      .select("starts_at, ends_at, all_day, category")
      .eq("user_id", userId)
      .lt("starts_at", calTo)
      .gt("ends_at", calFrom),
    // Ajustes del usuario que tocan la semana, en orden de creación (gana el último: ADR 0014).
    admin
      .from("context_overrides")
      .select("date_from, date_to, anchor_date, away, available_facilities, load, no_training")
      .eq("user_id", userId)
      .lte("date_from", addDays(weekStart, 6))
      .gte("date_to", weekStart)
      .order("created_at")
      .order("id"),
    // Ejercicios de los últimos 7 días: qué músculos ya trabajaste (ADR 0040). No es crítico.
    admin
      .from("log_exercises")
      .select("log_id, exercise, sets, reps, kg, session_logs!inner(date, user_id, sport_id)")
      .eq("session_logs.user_id", userId)
      .eq("session_logs.sport_id", "gym")
      .gte("session_logs.date", addDays(today, -MUSCLE_DAYS))
      .lte("session_logs.date", today)
      .limit(500),
    // Cómo partió (ADR 0045), aparte: no es crítico y sin la migración 0026 la columna no existe.
    admin.from("profiles").select("experience").eq("id", userId).maybeSingle(),
    // Tu plan fijo (ADR 0047).
    admin.from("routine_sessions").select("weekday, sport_id, part").eq("user_id", userId),
  ]);
  for (const r of [sportsRes, slotsRes, logsRes, currentRes, prevRes, catalogRes, eventsRes, overridesRes]) if (r.error) throw r.error;
  if (gymRes.error) console.error("[plan] ejercicios; se rota por preferencia", gymRes.error);
  if (experienceRes.error) console.error("[plan] experiencia; se planifica como siempre", experienceRes.error.code);
  // Sin poder leerlo no se planifica: se reemplazaría tu plan fijo por uno de la app. Sin la migración 0027, no hay.
  const routine = routineOf(routineRes);
  if (routine === "error") throw routineRes.error;
  const gym = gymRes.error ? null : gymByLog(gymRes.data ?? []);
  // Última vez de cada deporte tuyo, sin límite de fecha (retomar desde 14 días, ADR 0021): una consulta por deporte,
  // exacta y liviana (índice por usuario y fecha). No es crítico: si falla, el motor no propone retomar ese deporte.
  const lastDoneBySport: Record<string, string> = {};
  await Promise.all(
    (sportsRes.data ?? []).map(async (s) => {
      const { data, error } = await admin
        .from("session_logs")
        .select("date")
        .eq("user_id", userId)
        .eq("sport_id", s.sport_id)
        .lte("date", today)
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) console.error("[plan] última vez", s.sport_id, error);
      else if (data) lastDoneBySport[s.sport_id as string] = data.date as string;
    }),
  );

  const profileTarget: number = profileRes.data!.target_days_per_week ?? 3;
  const startedOn = startedOnOf(profileRes.data!);
  // Si partiste a mitad de esta semana, su meta es proporcional a los días que quedaban (ADR 0029).
  const isFirstWeek = startedOn !== null && weekStartOf(startedOn) === weekStart;
  const baseTargetDays = isFirstWeek ? firstWeekTargetDays(profileTarget, startedOn, weekdaysOf(routine)) : profileTarget;
  // Ajuste de esta semana (quitar "un día menos" / agregar extra, ADR 0018 §4). La meta del perfil no cambia.
  const targetDaysAdjust: number = (currentRes.data?.target_days_adjust as number | null) ?? 0;
  const focusSportId = (profileRes.data!.focus_sport_id as string | null) ?? null;
  const sports = (sportsRes.data ?? [])
    .sort((a, b) => (b.preference ?? 3) - (a.preference ?? 3) || String(a.sport_id).localeCompare(String(b.sport_id)))
    .map((s) => ({ sportId: s.sport_id as string, typicalDurationMin: (s.typical_duration_min as number) ?? 45 }));
  const slots: AvailabilitySlot[] = (slotsRes.data ?? []).map((a) => ({ weekday: a.weekday, startTime: a.start_time, endTime: a.end_time }));
  const logs: StoredLog[] = (logsRes.data ?? []).map((l) => ({
    id: l.id as string,
    date: l.date,
    sportId: l.sport_id,
    durationMin: l.duration_min,
    rpe: l.rpe ?? undefined,
    intensity: (l.intensity as Intensity | null) ?? undefined,
    source: "manual",
    plannedSessionId: (l.planned_session_id as string | null) ?? null,
    tap: l.source === "tap",
  }));

  const tapLogBySession = new Map(logs.flatMap((l) => (l.tap && l.plannedSessionId ? [[l.plannedSessionId, l] as const] : [])));
  const currentSessions: StoredSession[] = (currentRes.data?.planned_sessions ?? []).map((s: Record<string, unknown>) => ({
    sourceId: s.id as string,
    date: s.date as string,
    sportId: s.sport_id as string,
    durationMin: s.duration_min as number,
    intensity: s.intensity as PlannedSession["intensity"],
    status: s.status as PlannedSession["status"],
    ...(s.purpose ? { purpose: s.purpose as Purpose } : {}),
    // Las razones del motor se conservan al replanificar las sesiones que se mantienen (ADR 0021).
    ...(() => {
      const reasons = parseReasons(s.reasons);
      return reasons && !s.edited_by_user ? { reasons } : {};
    })(),
    ...(s.alt_sport_id && s.alt_duration_min ? { alt: { sportId: s.alt_sport_id as string, durationMin: s.alt_duration_min as number } } : {}),
    ...(s.edited_by_user ? { editedByUser: true } : {}),
    // Su registro manda; si no dijo intensidad (natación con metros), vale la planificada (ADR 0036).
    ...(() => {
      const log = s.status === "done" ? tapLogBySession.get(s.id as string) : undefined;
      return log ? { loggedIntensity: log.intensity ?? (s.intensity as Intensity) } : {};
    })(),
  }));

  // Calendario (ADR 0012): días fuera, sin intensidad y bloques ocupados; ajustes del usuario encima (ADR 0014).
  const events = (eventsRes.data ?? []).map((e) =>
    toDayEvent({ allDay: e.all_day, startsAt: e.starts_at, endsAt: e.ends_at, category: e.category as EventCategory }, tz),
  );
  const contexts = applyOverrides(dayContexts(events, datesOfWeek(weekStart)), toEngineOverrides((overridesRes.data ?? []) as StoredRow[]));
  const catalog = (catalogRes.data ?? []).map((s) => ({ sportId: s.id as string, requirements: (s.requirements as string[]) ?? [] }));
  // getConstraints/applyCalendar de v1 siguen siendo la fuente de "qué días se puede" (horarios + calendario).
  // La carga máxima semanal de v1 ya no se usa (ADR 0017): el tope ahora es por sesión.
  const calendar = applyCalendar(getConstraints(slots, [], weekStart, today, RULES.goalMin), contexts, slots, catalog);

  const prevWeekSessions: PlannedSession[] = (prevRes.data?.planned_sessions ?? []).map((s: Record<string, unknown>) => ({
    date: s.date as string,
    sportId: s.sport_id as string,
    durationMin: s.duration_min as number,
    intensity: s.intensity as PlannedSession["intensity"],
    status: s.status as PlannedSession["status"],
  }));
  const { context, trainedDates } = buildPlanContextV2({ weekStart, today, calendar, logs, prevWeekSessions, gym });

  return {
    today,
    weekStart,
    tz,
    plan: currentRes.data ? { id: currentRes.data.id as string, createdAt: currentRes.data.created_at as string } : null,
    currentSessions,
    baseTargetDays,
    targetDaysAdjust,
    // Igual que nextTargetAdjust: el ajuste es relativo a la meta del perfil ya acotada.
    targetDays: effectiveTargetDays(effectiveTargetDays(baseTargetDays, 0), targetDaysAdjust),
    focusSportId,
    routine,
    sports,
    // Deportes que necesitan compañero: no sirven de plan B del fútbol (ADR 0021).
    partnerSports: catalog.filter((c) => c.requirements.includes("partner")).map((c) => c.sportId),
    lastDoneBySport,
    // Para decir qué cambió en el plan al editar (plan-changes).
    sportNames: Object.fromEntries((catalogRes.data ?? []).map((s) => [s.id as string, s.name as string])),
    context,
    trainedDates,
    starting: isStarting((experienceRes.data?.experience as Experience | null | undefined) ?? null, logs, today, profileTarget),
    // Para volver a armar el contexto si una edición cambia los registros (edit-flow).
    calendar,
    logs,
    prevWeekSessions,
    gym,
    /** Dato heredado (Progreso ya mide días, ADR 0017): se sigue escribiendo hasta que se borre la columna. */
    legacyMinutesGoal: (profileRes.data!.weekly_minutes_goal as number | null) ?? 150,
  };
}

/** Completa la semana con el motor alrededor de lo conservado. */
export function regenerate(w: WeekState, kept: PlannedSession[], targetDays: number, plannedDates?: string[]) {
  const { sessions: fresh, shortBy } = generateWeek({
    targetDays,
    sports: w.sports,
    partnerSports: w.partnerSports,
    lastDoneBySport: w.lastDoneBySport,
    focusSportId: w.focusSportId,
    context: w.context,
    existingSessions: kept,
    trainedDates: w.trainedDates,
    starting: w.starting,
    routine: w.routine,
    plannedDates,
  });
  return { fresh, shortBy };
}

/**
 * Regla central (CLAUDE.md, ADR 0017 §3, ADR 0018 §3): un plan solo se guarda sin bloqueos y sin advertencias
 * que no hayas aceptado tú (las de tus sesiones editadas). Devuelve por qué no, o null si se puede guardar.
 */
export function unsavableReason(sessions: PlannedSession[], w: WeekState): string | null {
  const check = validatePlanV2(sessions, w.context);
  const pending = [...check.blocks, ...unacceptedWarnings(check, sessions)];
  return pending.length ? pending.map((v) => v.rule).join(", ") : null;
}

async function createPlanVersion(
  admin: Admin,
  userId: string,
  today: string,
  trigger: Trigger,
  onlyIfMissing: boolean,
  opts: {
    reasons?: AdaptReason[];
    /** Primera oración de la explicación, en vez de la que sale de `reasons`. */
    note?: string;
    /** Se evalúa con el plan vigente recién leído (también en cada reintento): si es false, no se guarda nada. */
    stillNeeded?: (currentCreatedAt: string, timeZone: string) => boolean;
  } = {},
): Promise<SaveResult> {
  const reasons = opts.reasons ?? [];
  const w = await loadWeek(admin, userId, today);
  if (w.plan && opts.stillNeeded && !opts.stillNeeded(w.plan.createdAt, w.tz)) return "skipped";

  // Se conserva lo que ya pasó, lo ya resuelto y tus ediciones; desde hoy se vuelve a planificar.
  // Si un cambio (calendario, ajustes) dejó con un bloqueo una sesión tuya, vuelve al motor (ADR 0018 §3):
  // si no, el plan nunca se podría guardar y la semana dejaría de adaptarse.
  const { kept, released } = releaseBlockedEdits(w.currentSessions.filter((s) => keptOnReplan(s, today)), w.context);
  const { fresh, shortBy } = regenerate(
    w,
    kept,
    w.targetDays,
    // Si cambiaste tus ajustes, manda tu plan fijo nuevo; si no, se respeta lo que ya se movió.
    trigger === "setup_changed" || !w.plan ? undefined : enginePendingDates(w.currentSessions, today),
  );
  const fixedDays = w.routine?.length ?? 0;

  const sessions: PlannedSession[] = [...kept, ...fresh];
  // ¿Cambió algo desde hoy? (para que la nota no diga "reacomodé" si el plan quedó igual)
  const key = (s: PlannedSession) => [s.date, s.sportId, s.durationMin, s.intensity, s.purpose ?? "", s.alt?.sportId ?? "", s.alt?.durationMin ?? ""].join("|");
  const before = w.currentSessions.filter((s) => s.status === "pending" && s.date >= today && !s.editedByUser).map(key).sort();
  const unchanged = before.join(";") === fresh.map(key).sort().join(";");
  // Si no se puede guardar, NO se guarda nada (el plan anterior sigue vigente): sería un bug del motor.
  const reason = unsavableReason(sessions, w);
  if (reason) throw new Error(`Plan generado inválido: ${reason}`);

  // Sin plan previo, cualquier versión es la inicial (aunque la haya disparado un cambio).
  const effectiveTrigger: Trigger = w.plan ? trigger : "initial";
  const { error } = await admin.rpc("save_week_plan", {
    p_user: userId,
    p_week_start: w.weekStart,
    p_target_minutes: w.legacyMinutesGoal,
    p_target_load: plannedWeekLoad(sessions, today),
    p_rationale: rationaleOf(effectiveTrigger, w.targetDays, shortBy, reasons, unchanged, released.length, opts.note, fixedDays),
    p_sessions: sessions,
    p_trigger: effectiveTrigger,
    p_expected_plan: w.plan?.id ?? null,
    p_only_if_missing: onlyIfMissing,
  });
  if (error) throw error;
  return unchanged && released.length === 0 ? "same" : "changed";
}

/** Explicación honesta del plan (se guarda con cada versión). */
function rationaleOf(
  trigger: Trigger,
  targetDays: number,
  shortBy: number,
  reasons: AdaptReason[] = [],
  unchanged = false,
  released = 0,
  custom?: string,
  fixedDays = 0,
): string {
  // Que una sesión tuya se reemplace es lo primero que hay que saber (es la oración que muestra Hoy).
  const note = releasedNote(released) ?? custom ?? (trigger === "daily_adapt" ? adaptNote(reasons, unchanged) : null);
  const why =
    trigger === "initial"
      ? "Plan de la semana"
      : trigger === "calendar_changed"
        ? "Plan actualizado desde hoy por cambios en tu calendario o en tus ajustes"
        : trigger === "daily_adapt"
          ? "Plan reacomodado desde hoy"
          : "Plan actualizado desde hoy por cambios en tu configuración";
  const days = (n: number) => (n === 1 ? "1 día" : `${n} días`);
  // Si quitaste días hasta llegar a 0 (ADR 0018 §4), no tiene sentido hablar de "0 días a la semana".
  const base =
    targetDays === 0
      ? `${why}: esta semana bajaste tu meta a 0 días, así que no agrego sesiones.`
      : fixedDays > 0
        ? `${why}: tu plan fijo de ${days(fixedDays)}${targetDays > fixedDays ? ` y ${days(targetDays - fixedDays)} más en tus horarios` : ""}. Si una sesión no se puede hacer en su día, busca otro de tus horarios.`
        : `${why}: ${days(targetDays)} a la semana en tus horarios, separados para recuperarte, con como máximo 1 sesión exigente cada 3.`;
  // Con meta 7, el plan deja igual 1 día de descanso: eso no es falta de horarios.
  const restDay = targetDays === 7 ? 1 : 0;
  const lacking = shortBy - restDay;
  // En la adaptación diaria, la primera oración explica el porqué: es la que Hoy muestra (planNoteOf).
  const parts = note ? [note, base] : [base];
  if (restDay > 0) parts.push("Siempre queda 1 día de descanso, así que se planifican como máximo 6.");
  if (lacking > 0) {
    parts.push(`Con los horarios que quedan esta semana ${lacking === 1 ? "no cabe 1 día" : `no caben ${days(lacking)}`} de tu meta.`);
  }
  return parts.join(" ");
}
