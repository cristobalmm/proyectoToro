"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { RULES } from "@coach/core";
import { isSupabaseConfigured } from "@/lib/env";
import { todayIn } from "@/lib/plan/dates";
import { parseEditRequest } from "@/lib/plan/edit-request";
import { doneSportOf } from "@/lib/plan/log-input";
import { mayBeHard, readLogForm, writeLog, type CompleteState } from "@/lib/plan/log-write";
import { editWeekPlan, findDoneSession, otherTapLogs, STALE, type EditOutcome } from "@/lib/plan/plan-edit";
import { easeAfterLog } from "@/lib/plan/plan-service";
import { hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Edita una sesión de tu plan, la quita o agrega una (ADR 0018), siempre sobre el plan que viste (`expectedPlanId`).
 * Si la edición tiene advertencias que no aceptaste, no guarda: devuelve por qué es arriesgado y una alternativa.
 * Para guardar igual, se vuelve a llamar con esas reglas en `acceptedRules`.
 */
export async function editPlan(raw: unknown, expectedPlanId: unknown, acceptedRules: unknown = []): Promise<EditOutcome> {
  if (!isSupabaseConfigured() || !hasSecretKey()) return { status: "error", message: "Vista previa: conecta Supabase para guardar." };

  const req = parseEditRequest(raw);
  const accepted =
    Array.isArray(acceptedRules) && acceptedRules.length <= 20 && acceptedRules.every((r) => typeof r === "string" && r.length <= 40)
      ? (acceptedRules as string[])
      : null;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  // El plan que dibujó la app: toda edición es sobre ese plan (ADR 0018 §3).
  const planId = typeof expectedPlanId === "string" && UUID.test(expectedPlanId) ? expectedPlanId : null;
  if (!req.ok || !accepted || !planId) return { status: "error", message: "Solicitud inválida." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile, error: profileError } = await supabase.from("profiles").select("timezone").eq("id", user.id).single();
  if (profileError || !profile) return { status: "error", message: "No se pudo guardar. Inténtalo de nuevo." };

  // Una pantalla abierta desde ayer: "Agregar sesión" para un día que ya pasó no dice que la hiciste. No se registra sola.
  const today = todayIn(profile.timezone);
  if (req.value.kind === "add" && !req.value.done && req.value.session.date < today) {
    revalidatePath("/");
    return { status: "error", message: STALE };
  }

  try {
    const outcome = await editWeekPlan(user.id, today, req.value, accepted, planId);
    // También si el plan cambió: así Hoy muestra el plan nuevo (con sus sesiones) y no reintentas sobre el viejo.
    if (outcome.status === "saved" || (outcome.status === "error" && outcome.message === STALE)) revalidatePath("/");
    return outcome;
  } catch (e) {
    console.error("[plan-edit]", e instanceof Error ? e.message : e);
    return { status: "error", message: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo." };
  }
}

const PARTIAL =
  "Tu sesión quedó como hecha, pero no se guardó el detalle que anotaste. Toca el día y ábrela para completarlo.";

/**
 * "La hice" cuando además cambia el plan (ADR 0027): un día pasado, otro día u otro deporte, o una sesión que no estaba.
 * Primero valida el formulario completo; después guarda el plan con la sesión hecha (mismas reglas que `editPlan`) y al
 * final su registro. Si lo último falla, lo dice: la sesión ya quedó hecha.
 */
export async function logEditedSession(formData: FormData, raw: unknown, expectedPlanId: unknown): Promise<CompleteState> {
  const at = Date.now();
  const invalid: CompleteState = { formError: "Solicitud inválida.", at };
  const parsed = parseEditRequest(raw);
  if (!parsed.ok || parsed.value.kind === "remove" || typeof expectedPlanId !== "string") return invalid;
  let req = parsed.value;

  const supabase = await createClient();
  let before: DoneBefore | null = null;
  if (req.kind === "update") {
    if (req.changes.status !== undefined && req.changes.status !== "done") return invalid;
    // RLS: solo sesiones de tus planes.
    const { data } = await supabase
      .from("planned_sessions")
      .select("date, sport_id, duration_min, intensity, status, alt_sport_id")
      .eq("id", req.sessionId)
      .maybeSingle();
    if (!data) return { formError: STALE, at };
    before = data as DoneBefore;
    if (before.status !== "done" && req.changes.status !== "done") return invalid;
  }
  const planSport = req.kind === "add" ? req.session.sportId : (req.changes.sportId ?? before!.sport_id);
  // El plan B solo sigue valiendo si no cambiaste ni el día ni el deporte.
  const sameSlot = req.kind === "update" && req.changes.date === undefined && req.changes.sportId === undefined;
  const chosen = doneSportOf(planSport, sameSlot ? before!.alt_sport_id : null, formData.get("sport"));
  if (chosen === null) return { formError: STALE, at };
  const form = readLogForm(formData, chosen);
  if (!form.ok) return form.state;
  // Una sesión que no estaba en el plan queda con lo que hiciste de verdad.
  if (req.kind === "add") {
    const { durationMin, intensity } = form.value.input;
    // El plan admite hasta 300 min por sesión y el registro hasta 600: el tiempo real queda en el registro.
    const planned = Math.min(durationMin, RULES.maxSessionMinutes);
    req = { ...req, session: { ...req.session, durationMin: planned, intensity: intensity ?? req.session.intensity } };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", user.id).single();
  if (!profile) return { formError: "No se pudo guardar. Inténtalo de nuevo.", at };
  const today = todayIn(profile.timezone);
  if (req.kind === "add") {
    // Lo pasado se agrega como hecho; lo de hoy, solo si dices que ya la hiciste (ADR 0018 §1).
    if (req.session.date > today || (req.session.date === today && !req.done)) return invalid;
    req = { ...req, done: true };
  }
  let others: string[];
  try {
    others = await otherTapLogs(user.id, expectedPlanId, req.kind === "update" ? req.sessionId : null);
  } catch (e) {
    console.error("[plan-edit] logs", e);
    return { formError: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.", at };
  }

  const outcome = await editPlan(req, expectedPlanId);
  if (outcome.status === "error") return { formError: outcome.message, at };
  // Una sesión hecha nunca pide confirmar advertencias (validatePlanV2 solo mira lo pendiente): no debería pasar.
  if (outcome.status === "needs_confirmation") return { formError: outcome.warnings.map((w) => w.message).join(" "), at };

  const partial: CompleteState = { partial: PARTIAL, notices: outcome.notices, at };
  try {
    const target =
      req.kind === "add"
        ? req.session
        : {
            date: req.changes.date ?? before!.date,
            sportId: planSport,
            durationMin: req.changes.durationMin ?? before!.duration_min,
            intensity: req.changes.intensity ?? before!.intensity,
          };
    const sessionId = await findDoneSession(user.id, outcome.planId, target, others);
    if (!sessionId || (await writeLog(supabase, { sessionId, sportId: planSport }, form.value))) return partial;
    // Después del registro, que trae la intensidad real: si fue exigente, puede bajar lo que viene (ADR 0036).
    const savedId = mayBeHard(form.value.input) ? await easeAfterLog(user.id, today, sessionId) : sessionId;
    revalidatePath("/");
    return { ok: true, sessionId: savedId, notices: outcome.notices, at };
  } catch (e) {
    console.error("[plan-edit] registro", e);
    return partial;
  }
}

type DoneBefore = { date: string; sport_id: string; duration_min: number; intensity: string; status: string; alt_sport_id: string | null };
