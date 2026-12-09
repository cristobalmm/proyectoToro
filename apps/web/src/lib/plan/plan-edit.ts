import "server-only";
import type { SessionChanges } from "@coach/core";
import { planEdit, STALE } from "@/lib/plan/edit-flow";
import type { EditRequest } from "@/lib/plan/edit-request";
import { ensureWeekPlan, loadWeek } from "@/lib/plan/plan-service";
import { createAdminClient } from "@/lib/supabase/admin";

export type { EditWarning } from "@/lib/plan/edit-flow";
export { STALE } from "@/lib/plan/edit-flow";
export type EditOutcome =
  | { status: "saved"; notices: string[] }
  | { status: "needs_confirmation"; planId: string; warnings: { rule: string; message: string; alternative: SessionChanges | null }[]; notices: string[] }
  | { status: "error"; message: string };

const FAILED = "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.";

/**
 * Edita la semana de hoy (ADR 0018). Primero pone el plan al día (calendario cambiado, adaptación diaria): así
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
  const w = await loadWeek(admin, userId, today);
  const r = planEdit({ ...w, planId: w.plan?.id ?? null }, req, acceptedRules, expectedPlanId);
  if (r.kind === "error") return { status: "error", message: r.message };
  if (r.kind === "confirm") return { status: "needs_confirmation", planId: r.planId, warnings: r.warnings, notices: r.notices };

  const { error } = await admin.rpc("edit_week_plan", {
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
    return { status: "error", message: /plan_changed|unknown session|week closed/.test(error.message ?? "") ? STALE : FAILED };
  }
  return { status: "saved", notices: r.notices };
}
