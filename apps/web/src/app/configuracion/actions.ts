"use server";

import { toAvailabilitySlots, validateSetup, withRoutineSlots, type DayPart, type Experience, type SetupInput, type SetupIssue } from "@coach/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { todayIn } from "@/lib/plan/dates";
import { replanWeek } from "@/lib/plan/plan-service";
import { hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type SetupState = { errors: SetupIssue[]; saveError?: string };

const PARTS: DayPart[] = ["morning", "afternoon", "evening"];

/** Lee el formulario. Todo lo que llega del navegador se trata como no confiable. */
function parseForm(formData: FormData): SetupInput {
  const sports = formData
    .getAll("sport")
    .filter((id): id is string => typeof id === "string")
    .map((id) => ({ sportId: id, typicalDurationMin: Number(formData.get(`duration_${id}`)) }));
  const availability = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    parts: PARTS.filter((p) => formData.get(`slot_${weekday}_${p}`) === "on"),
  }));
  const focus = formData.get("focus");
  // El formulario solo manda "asksExperience" si la base ya tiene la columna (migración 0026).
  const asks = formData.get("asksExperience") === "1";
  // Igual con el plan fijo (migración 0027). Un día sin deporte es descanso.
  const asksRoutine = formData.get("asksRoutine") === "1";
  const routine =
    formData.get("planMode") !== "own"
      ? null
      : Array.from({ length: 7 }, (_, weekday) => ({
          weekday,
          sportId: String(formData.get(`routine_${weekday}_sport`) ?? ""),
          part: String(formData.get(`routine_${weekday}_part`) ?? "") as DayPart,
        })).filter((r) => r.sportId !== "");
  return {
    ...(asksRoutine ? { routine } : {}),
    ...(asks ? { experience: (formData.get("experience") ?? null) as Experience | null } : {}),
    targetDaysPerWeek: Number(formData.get("targetDays")),
    focusSportId: typeof focus === "string" && focus !== "" ? focus : null,
    sports,
    availability,
  };
}

/**
 * Guarda la configuración: valida con las MISMAS reglas que muestra el formulario
 * (nunca confiar en la validación del navegador) y llama a la función SQL transaccional.
 */
export async function saveSetup(_prev: SetupState, formData: FormData): Promise<SetupState> {
  if (!isSupabaseConfigured()) {
    return { errors: [], saveError: "Vista previa: conecta Supabase para guardar." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // El catálogo real, para rechazar deportes inventados con un mensaje claro.
  const { data: catalog, error: catalogError } = await supabase.from("sports").select("id");
  if (catalogError || !catalog) {
    return { errors: [], saveError: "No se pudo verificar el catálogo de deportes. Inténtalo de nuevo." };
  }

  const input = parseForm(formData);
  const result = validateSetup(input, { knownSports: catalog.map((s) => s.id as string) });
  if (!result.ok) return { errors: result.errors };

  const { error } = await supabase.rpc("save_setup_v2", {
    p_target_days: input.targetDaysPerWeek,
    p_focus: input.focusSportId,
    p_sports: input.sports,
    p_slots: toAvailabilitySlots(withRoutineSlots(input.availability, input.routine ?? [])),
  });

  if (error) {
    console.error("[setup] save_setup falló", error);
    return { errors: [], saveError: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo." };
  }

  // Aparte de la función SQL (ADR 0045). Va antes de rehacer el plan, que la usa.
  let experienceError = false;
  if (input.experience !== undefined) {
    const saved = await supabase.from("profiles").update({ experience: input.experience }).eq("id", user.id);
    if (saved.error) console.error("[setup] experiencia", saved.error);
    experienceError = Boolean(saved.error);
  }

  // El plan fijo también va aparte y antes de rehacer el plan (ADR 0047).
  let routineError = false;
  if (input.routine !== undefined) {
    const saved = await supabase.rpc("save_routine", { p_sessions: input.routine ?? [] });
    if (saved.error) console.error("[setup] plan fijo", saved.error);
    routineError = Boolean(saved.error);
  }

  // Ya se guardó: las páginas que el navegador tenía en caché (30 s, next.config) muestran datos viejos.
  // Se invalidan todas, también si después falla el replan (la configuración nueva igual quedó guardada).
  revalidatePath("/", "layout");

  // Con la nueva configuración, el plan se rehace desde hoy (el pasado se conserva).
  if (hasSecretKey()) {
    const { data: profile } = await supabase.from("profiles").select("timezone").single();
    try {
      await replanWeek(user.id, todayIn(profile?.timezone));
    } catch (e) {
      console.error("[setup] no se pudo replanificar", e);
      return {
        errors: [],
        saveError: "Tu configuración se guardó, pero no se pudo actualizar el plan de esta semana. Vuelve a tocar Guardar.",
      };
    }
  }

  if (routineError) {
    return { errors: [], saveError: "Se guardó todo menos tu plan fijo. Vuelve a tocar Guardar." };
  }
  if (experienceError) {
    return { errors: [], saveError: "Se guardó todo menos cómo partes. Vuelve a tocar Guardar." };
  }
  redirect("/");
}
