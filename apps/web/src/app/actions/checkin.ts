"use server";

import { revalidatePath } from "next/cache";
import { weekStartOf } from "@coach/core";
import { todayIn } from "@/lib/plan/dates";
import { afterLateLog } from "@/lib/plan/plan-service";
import { hasSecretKey } from "@/lib/supabase/admin";
import { doneSportOf } from "@/lib/plan/log-input";
import { WEEK_CLOSED } from "@/lib/plan/plan-messages";
import { LOG_STALE } from "@/lib/plan/log-messages";
import { readLogForm, writeLog, type CompleteState } from "@/lib/plan/log-write";
import { createClient } from "@/lib/supabase/server";

export type CheckinStatus = "done" | "skipped" | "pending";

/** Marca una sesión del plan vigente. La función SQL verifica que la sesión sea del usuario. */
export async function setSessionStatus(sessionId: string, status: CheckinStatus): Promise<{ error?: string }> {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (typeof sessionId !== "string" || !UUID.test(sessionId) || !["done", "skipped", "pending"].includes(status)) {
    return { error: "Solicitud inválida." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_session_status", { p_session: sessionId, p_status: status });
  if (error) {
    console.error("[checkin]", error);
    if (/past week/.test(error.message ?? "")) return { error: WEEK_CLOSED };
    return { error: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo." };
  }
  revalidatePath("/");
  return {};
}

/**
 * Registra una sesión como hecha CON sus detalles (ADR 0016). Valida igual que la base (`complete_session`),
 * que además verifica que la sesión sea del usuario, de esta semana o la anterior (ADR 0035) y no futura.
 */
export async function completeSession(_prev: CompleteState, formData: FormData): Promise<CompleteState> {
  const at = Date.now();
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const sessionId = formData.get("sessionId");
  if (typeof sessionId !== "string" || !UUID.test(sessionId)) return { formError: "Solicitud inválida.", at };

  const supabase = await createClient();
  // Los deportes posibles salen de la base (RLS: solo sesiones de sus planes): el de la sesión o su plan B
  // (fútbol, ADR 0021). Del formulario solo se acepta elegir uno de esos dos.
  const { data: session } = await supabase.from("planned_sessions").select("date, sport_id, alt_sport_id").eq("id", sessionId).maybeSingle();
  if (!session) return { formError: STALE, at };
  const chosen = doneSportOf(session.sport_id as string, (session.alt_sport_id as string | null) ?? null, formData.get("sport"));
  if (chosen === null) return { formError: STALE, at };

  const form = readLogForm(formData, chosen);
  if (!form.ok) return form.state;
  const failed = await writeLog(supabase, { sessionId, sportId: session.sport_id as string }, form.value);
  if (failed) {
    if (failed.formError === STALE) revalidatePath("/");
    return failed;
  }
  await reviewIfPreviousWeek(supabase, session.date as string);
  revalidatePath("/");
  return { ok: true, at };
}

const STALE = LOG_STALE;

/** Si lo que registraste es de la semana anterior, revisa que el plan de esta siga cumpliendo las reglas (ADR 0035). */
async function reviewIfPreviousWeek(supabase: Awaited<ReturnType<typeof createClient>>, date: string): Promise<void> {
  if (!hasSecretKey()) return;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", auth.user.id).maybeSingle();
  const today = todayIn(profile?.timezone as string | undefined);
  if (date < weekStartOf(today)) await afterLateLog(auth.user.id, today);
}
