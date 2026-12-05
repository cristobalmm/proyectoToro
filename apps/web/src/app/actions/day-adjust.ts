"use server";

import { addDays, isIsoDate, weekStartOf } from "@coach/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { todayIn } from "@/lib/plan/dates";
import { isDayChoice, isFacility, toRows } from "@/lib/plan/day-adjust";
import { ensureWeekPlan } from "@/lib/plan/plan-service";
import { hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type DayAdjustState = { ok?: boolean; error?: string; at?: number };

/**
 * Guarda el ajuste de un día (ADR 0014) con `save_day_adjustment`: reemplaza el anterior de ese día (y su víspera)
 * en una transacción y marca el cambio. Luego rehace el plan; si eso falla, el ajuste queda guardado y la próxima
 * carga de Hoy rehace el plan (la marca es más nueva que el plan).
 */
export async function saveDayAdjustment(_prev: DayAdjustState, formData: FormData): Promise<DayAdjustState> {
  const at = Date.now();
  if (!isSupabaseConfigured() || !hasSecretKey()) return { error: "Vista previa: conecta Supabase para guardar.", at };

  const date = formData.get("date");
  const choice = formData.get("choice");
  if (!isIsoDate(date) || !isDayChoice(choice)) return { error: "Datos inválidos.", at };
  const facilities = formData.getAll("facility").filter(isFacility);
  const includePrevDay = formData.get("prevDay") === "on";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile, error: profileError } = await supabase.from("profiles").select("timezone").eq("id", user.id).single();
  if (profileError || !profile) return { error: "No se pudo guardar. Inténtalo de nuevo.", at };
  const today = todayIn(profile.timezone);

  // Solo días de esta semana, desde hoy: el pasado ya pasó y otras semanas aún no tienen plan.
  if (date < today || date > addDays(weekStartOf(today), 6)) return { error: "Solo puedes ajustar días desde hoy hasta el domingo.", at };

  const { error } = await supabase.rpc("save_day_adjustment", {
    p_date: date,
    p_rows: toRows({ date, choice, facilities, includePrevDay }, today),
  });
  if (error) {
    console.error("[ajuste] save_day_adjustment", error.code);
    return { error: "No se pudo guardar. Inténtalo de nuevo.", at };
  }

  // ensureWeekPlan ve la marca nueva y rehace el plan (o lo deja para la próxima carga si falla).
  await ensureWeekPlan(user.id, today).catch((e) => console.error("[ajuste] replan", e instanceof Error ? e.message : e));
  revalidatePath("/");
  return { ok: true, at };
}
