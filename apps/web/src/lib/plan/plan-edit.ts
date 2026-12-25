import "server-only";
import { addDays, weekStartOf, type SessionChanges } from "@coach/core";
import { pickLogged } from "@/lib/plan/edit-ui";
import { planEdit, STALE } from "@/lib/plan/edit-flow";
import { WEEK_CLOSED } from "@/lib/plan/plan-messages";
import type { EditRequest } from "@/lib/plan/edit-request";
import { ensureWeekPlan, loadWeek, type Admin } from "@/lib/plan/plan-service";
import { createAdminClient } from "@/lib/supabase/admin";

export type { EditWarning } from "@/lib/plan/edit-flow";
export { STALE } from "@/lib/plan/edit-flow";
export type EditOutcome =
  | { status: "saved"; notices: string[]; planId: string }
  | { status: "needs_confirmation"; planId: string; warnings: { rule: string; message: string; alternative: SessionChanges | null }[]; notices: string[] }
  | { status: "error"; message: string };

const FAILED = "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.";

/**
 * Edita la semana de hoy (ADR 0018) o corrige la anterior (ADR 0035): la semana es la del plan que viste. Primero pone el plan al día (calendario cambiado, adaptación diaria): así
 * nunca te pide aceptar advertencias que no vienen de tu edición. La lógica está en edit-flow (pura, con tests);
 * aquí solo se lee y se guarda con edit_week_plan (candado, plan y estados esperados, reglas aceptadas).
 */
export async function editWeekPlan(
  userId: string,
  today: string,
  req: EditRequest,
  acceptedRules: string[],
  expectedPlanId: string,
): Promise<EditOutcome> {
  await ensureWeekPlan(userId, today);
  const admin = createAdminClient();
  const weekStart = await openWeekOf(admin, userId, today, expectedPlanId);
  if (!weekStart) return { status: "error", message: STALE };
  const w = await loadWeek(admin, userId, today, weekStart);
  const r = planEdit({ ...w, planId: w.plan?.id ?? null }, req, acceptedRules, expectedPlanId);
  if (r.kind === "error") return { status: "error", message: r.message };
  if (r.kind === "confirm") return { status: "needs_confirmation", planId: r.planId, warnings: r.warnings, notices: r.notices };

  const { data: newPlanId, error } = await admin.rpc("edit_week_plan", {
    p_user: userId,
    p_week_start: w.weekStart,
    p_expected_plan: r.rpc.expectedPlanId,
    p_expected_statuses: r.rpc.expectedStatuses,
    p_sessions: r.rpc.sessions,
    p_target_days_adjust: r.rpc.targetDaysAdjust,
    p_target_load: r.rpc.targetLoad,
    p_rationale: r.rpc.rationale,
    p_warnings: r.rpc.warnings,
    p_accepted_rules: r.rpc.acceptedRules,
  });
  if (error) {
    console.error("[plan-edit] edit_week_plan", error.code, error.message);
    if (/week closed/.test(error.message ?? "")) return { status: "error", message: WEEK_CLOSED };
    return { status: "error", message: /plan_changed|unknown session/.test(error.message ?? "") ? STALE : FAILED };
  }
  return { status: "saved", notices: r.notices, planId: newPlanId as string };
}

/** Lunes de la semana de ese plan tuyo, si todavía se puede tocar: la actual o la anterior. */
async function openWeekOf(admin: Admin, userId: string, today: string, planId: string): Promise<string | null> {
  const { data, error } = await admin.from("weekly_plans").select("week_start").eq("id", planId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  const monday = weekStartOf(today);
  const weekStart = data?.week_start as string | undefined;
  return weekStart === monday || weekStart === addDays(monday, -7) ? weekStart : null;
}

type DoneSession = { date: string; sportId: string; durationMin: number; intensity: string };

/** Registros por toque de tus otras sesiones de este plan (se conservan al editar: solo cambian de sesión). */
export async function otherTapLogs(userId: string, planId: string, sessionId: string | null): Promise<string[]> {
  const { data, error } = await createAdminClient()
    .from("session_logs")
    .select("id, planned_session_id, planned_sessions!inner(plan_id)")
    .eq("user_id", userId)
    .eq("source", "tap")
    .eq("planned_sessions.plan_id", planId);
  if (error) throw error;
  return (data ?? []).filter((l) => l.planned_session_id !== sessionId).map((l) => l.id as string);
}

/**
 * El id nuevo de la sesión que quedó hecha: cada edición crea otra versión del plan, con otros ids. Si hay dos iguales
 * el mismo día, se descartan las que ya tenían su registro (`others`); si aún hay duda, null: nunca se pisa otro registro.
 */
export async function findDoneSession(userId: string, planId: string, s: DoneSession, others: string[]): Promise<string | null> {
  const { data, error } = await createAdminClient()
    .from("planned_sessions")
    .select("id, weekly_plans!inner(user_id), session_logs(id)")
    .eq("plan_id", planId)
    .eq("weekly_plans.user_id", userId)
    .eq("date", s.date)
    .eq("sport_id", s.sportId)
    .eq("duration_min", s.durationMin)
    .eq("intensity", s.intensity)
    .eq("status", "done");
  if (error) throw error;
  return pickLogged((data ?? []).map((x) => ({ id: x.id as string, logIds: (x.session_logs as { id: string }[]).map((l) => l.id) })), others);
}
