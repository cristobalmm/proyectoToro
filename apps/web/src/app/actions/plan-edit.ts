"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { todayIn } from "@/lib/plan/dates";
import { parseEditRequest } from "@/lib/plan/edit-request";
import { editWeekPlan, STALE, type EditOutcome } from "@/lib/plan/plan-edit";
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

  try {
    const outcome = await editWeekPlan(user.id, todayIn(profile.timezone), req.value, accepted, planId);
    // También si el plan cambió: así Hoy muestra el plan nuevo (con sus sesiones) y no reintentas sobre el viejo.
    if (outcome.status === "saved" || (outcome.status === "error" && outcome.message === STALE)) revalidatePath("/");
    return outcome;
  } catch (e) {
    console.error("[plan-edit]", e instanceof Error ? e.message : e);
    return { status: "error", message: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo." };
  }
}
