import "server-only";
import {
  addDays,
  applyCalendar,
  applyOverrides,
  dayContexts,
  datesOfWeek,
  generatePlan,
  getConstraints,
  isActive,
  loadHistory,
  plannedLoad,
  validatePlan,
  weekMinutes,
  weekStartOf,
  type AvailabilitySlot,
  type EventCategory,
  type PlannedSession,
  type SessionLog,
} from "@coach/core";
import { toDayEvent, zonedToInstant } from "@/lib/calendar/local";
import { toEngineOverrides, type StoredRow } from "@/lib/plan/day-adjust";
import { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;
type Trigger = "initial" | "setup_changed" | "calendar_changed";

/**
 * Deja listo el plan de la semana:
 * - si no existe, lo crea;
 * - si el calendario cambió después de crearlo (`profiles.calendar_changed_at`), lo rehace desde hoy.
 *   Si rehacerlo falla, se registra y se mantiene el plan anterior; se vuelve a intentar en la próxima carga
 *   (la marca sigue siendo más nueva que el plan, así que el cambio nunca se pierde).
 */
export async function ensureWeekPlan(userId: string, today: string): Promise<void> {
  const admin = createAdminClient();
  const weekStart = weekStartOf(today);
  const [planRes, profileRes] = await Promise.all([
    admin
      .from("weekly_plans")
      .select("id, created_at")
      .eq("user_id", userId)
      .eq("week_start", weekStart)
      .eq("is_current", true)
      .maybeSingle(),
    admin.from("profiles").select("calendar_changed_at").eq("id", userId).single(),
  ]);
  if (planRes.error) throw planRes.error;
  if (profileRes.error) throw profileRes.error;

  const plan = planRes.data;
  if (!plan) {
    await withRetry(() => createPlanVersion(admin, userId, today, "initial", true));
    return;
  }
  const changedAt = profileRes.data.calendar_changed_at as string | null;
  if (changedAt && new Date(changedAt) > new Date(plan.created_at as string)) {
    try {
      await withRetry(() => createPlanVersion(admin, userId, today, "calendar_changed", false));
    } catch (e) {
      console.error("[plan] no se pudo replanificar por cambios del calendario; se mantiene el plan anterior", e instanceof Error ? e.message : e);
    }
  }
}

/** Rehace el plan desde hoy (cambió la configuración o el calendario). Conserva el pasado. */
export async function replanWeek(userId: string, today: string, trigger: Exclude<Trigger, "initial"> = "setup_changed"): Promise<void> {
  const admin = createAdminClient();
  await withRetry(() => createPlanVersion(admin, userId, today, trigger, false));
}

/** Si el plan cambió entre la lectura y el guardado (otra pestaña, un check-in), reintenta con datos frescos. */
async function withRetry(fn: () => Promise<void>, attempts = 3): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const changed = e instanceof Object && "message" in e && String(e.message).includes("plan_changed");
      if (!changed || i >= attempts) throw e;
    }
  }
}

async function createPlanVersion(admin: Admin, userId: string, today: string, trigger: Trigger, onlyIfMissing: boolean) {
  const weekStart = weekStartOf(today);
  const historyFrom = addDays(weekStart, -14);

  const profileRes = await admin.from("profiles").select("weekly_minutes_goal, timezone").eq("id", userId).single();
  if (profileRes.error) throw profileRes.error;
  const tz: string = profileRes.data.timezone || "America/Santiago";
  // Eventos que tocan la semana (más el lunes siguiente: un examen ahí deja el domingo sin intensidad).
  const calFrom = zonedToInstant(weekStart, 0, tz).toISOString();
  const calTo = zonedToInstant(addDays(weekStart, 8), 0, tz).toISOString();

  const [sportsRes, slotsRes, logsRes, currentRes, catalogRes, eventsRes, overridesRes] = await Promise.all([
    admin.from("user_sports").select("sport_id, typical_duration_min, preference").eq("user_id", userId),
    admin.from("availability").select("weekday, start_time, end_time").eq("user_id", userId),
    admin
      .from("session_logs")
      .select("date, sport_id, duration_min, rpe")
      .eq("user_id", userId)
      .gte("date", historyFrom)
      .lt("date", addDays(weekStart, 7)),
    admin
      .from("weekly_plans")
      .select("id, planned_sessions(id, date, sport_id, duration_min, intensity, status)")
      .eq("user_id", userId)
      .eq("week_start", weekStart)
      .eq("is_current", true)
      .maybeSingle(),
    admin.from("sports").select("id, requirements"),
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
  ]);
  for (const r of [sportsRes, slotsRes, logsRes, currentRes, catalogRes, eventsRes, overridesRes]) if (r.error) throw r.error;

  const goal: number = profileRes.data!.weekly_minutes_goal;
  const sports = (sportsRes.data ?? [])
    .sort((a, b) => (b.preference ?? 3) - (a.preference ?? 3) || String(a.sport_id).localeCompare(String(b.sport_id)))
    .map((s) => ({ sportId: s.sport_id as string, typicalDurationMin: (s.typical_duration_min as number) ?? 45 }));
  const slots: AvailabilitySlot[] = (slotsRes.data ?? []).map((a) => ({ weekday: a.weekday, startTime: a.start_time, endTime: a.end_time }));
  const logs: SessionLog[] = (logsRes.data ?? []).map((l) => ({
    date: l.date, sportId: l.sport_id, durationMin: l.duration_min, rpe: l.rpe ?? undefined, source: "manual",
  }));

  const history = loadHistory(logs, weekStart);
  const minutesDone = weekMinutes(logs, weekStart, today);

  // Se conserva lo que ya pasó o ya se resolvió; desde hoy se vuelve a planificar.
  const currentSessions: (PlannedSession & { sourceId: string })[] = (currentRes.data?.planned_sessions ?? []).map((s: Record<string, unknown>) => ({
    sourceId: s.id as string,
    date: s.date as string,
    sportId: s.sport_id as string,
    durationMin: s.duration_min as number,
    intensity: s.intensity as PlannedSession["intensity"],
    status: s.status as PlannedSession["status"],
  }));
  const kept = currentSessions.filter((s) => s.date < today || s.status !== "pending");

  // Calendario (ADR 0012): días fuera, sin intensidad, semana de examen y bloques ocupados.
  const events = (eventsRes.data ?? []).map((e) =>
    toDayEvent({ allDay: e.all_day, startsAt: e.starts_at, endsAt: e.ends_at, category: e.category as EventCategory }, tz),
  );
  const contexts = applyOverrides(
    dayContexts(events, datesOfWeek(weekStart)),
    // Lo derivado de otro día primero; lo elegido para cada día después (gana): ADR 0014.
    toEngineOverrides((overridesRes.data ?? []) as StoredRow[]),
  );
  // applyCalendar deriva de los requisitos qué deportes necesitan lugar y cuáles caben fuera de casa
  // (una sola fuente para el generador y para validatePlan).
  const catalog = (catalogRes.data ?? []).map((s) => ({ sportId: s.id as string, requirements: (s.requirements as string[]) ?? [] }));
  const constraints = applyCalendar(getConstraints(slots, history, weekStart, today, goal), contexts, slots, catalog);
  const fresh = generatePlan({ goal, minutesAlreadyDone: minutesDone, sports, constraints, existingSessions: kept });

  const sessions: PlannedSession[] = [...kept, ...fresh];
  // Sin plan previo, cualquier versión es la inicial (aunque la haya disparado un cambio).
  const effectiveTrigger: Trigger = currentRes.data ? trigger : "initial";
  // Regla central (CLAUDE.md): solo se guarda un plan que pase validatePlan().
  // Si no pasa, NO se guarda nada (el plan anterior sigue vigente): un plan generado inválido es un bug del motor.
  const check = validatePlan(sessions, constraints);
  if (!check.ok) {
    throw new Error(`Plan generado inválido: ${check.violations.map((v) => v.rule).join(", ")}`);
  }

  const { error } = await admin.rpc("save_week_plan", {
    p_user: userId,
    p_week_start: weekStart,
    p_target_minutes: goal,
    p_target_load: sessions.filter(isActive).reduce((s, x) => s + plannedLoad(x), 0),
    p_rationale:
      effectiveTrigger === "initial"
        ? "Plan inicial: sesiones repartidas en tus días disponibles, alternando deportes, con al menos un día de descanso."
        : effectiveTrigger === "calendar_changed"
          ? "Plan actualizado desde hoy por cambios en tu calendario o en tus ajustes."
          : "Plan actualizado desde hoy por cambios en tu configuración.",
    p_sessions: sessions,
    p_trigger: effectiveTrigger,
    p_expected_plan: currentRes.data?.id ?? null,
    p_only_if_missing: onlyIfMissing,
  });
  if (error) throw error;
}
