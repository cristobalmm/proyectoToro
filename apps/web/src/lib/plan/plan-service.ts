import "server-only";
import {
  addDays,
  generatePlan,
  getConstraints,
  isActive,
  loadHistory,
  plannedLoad,
  validatePlan,
  weekMinutes,
  weekStartOf,
  type AvailabilitySlot,
  type PlannedSession,
  type SessionLog,
} from "@coach/core";
import { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;
type Trigger = "initial" | "setup_changed";

/** Crea el plan de la semana si todavía no existe (no toca uno existente). */
export async function ensureWeekPlan(userId: string, today: string): Promise<void> {
  // (Rápido: si ya existe, no se arma nada.)
  const admin = createAdminClient();
  const weekStart = weekStartOf(today);
  const { data: existing, error } = await admin
    .from("weekly_plans")
    .select("id")
    .eq("user_id", userId)
    .eq("week_start", weekStart)
    .eq("is_current", true)
    .maybeSingle();
  if (error) throw error;
  if (existing) return;
  await withRetry(() => createPlanVersion(admin, userId, today, "initial", true));
}

/** Rehace el plan desde hoy (ej. el usuario cambió su configuración). Conserva el pasado. */
export async function replanWeek(userId: string, today: string): Promise<void> {
  const admin = createAdminClient();
  await withRetry(() => createPlanVersion(admin, userId, today, "setup_changed", false));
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

  const [profileRes, sportsRes, slotsRes, logsRes, currentRes] = await Promise.all([
    admin.from("profiles").select("weekly_minutes_goal").eq("id", userId).single(),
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
  ]);
  for (const r of [profileRes, sportsRes, slotsRes, logsRes, currentRes]) if (r.error) throw r.error;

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

  const constraints = getConstraints(slots, history, weekStart, today, goal);
  const fresh = generatePlan({ goal, minutesAlreadyDone: minutesDone, sports, constraints, existingSessions: kept });

  const sessions: PlannedSession[] = [...kept, ...fresh];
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
      trigger === "initial"
        ? "Plan inicial: sesiones repartidas en tus días disponibles, alternando deportes, con al menos un día de descanso."
        : "Plan actualizado desde hoy por cambios en tu configuración.",
    p_sessions: sessions,
    p_trigger: trigger,
    p_expected_plan: currentRes.data?.id ?? null,
    p_only_if_missing: onlyIfMissing,
  });
  if (error) throw error;
}
