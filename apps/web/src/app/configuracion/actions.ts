"use server";

import { toAvailabilitySlots, validateSetup, type DayPart, type SetupInput, type SetupIssue } from "@coach/core";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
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
  return { weeklyMinutesGoal: Number(formData.get("goal")), sports, availability };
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

  const { error } = await supabase.rpc("save_setup", {
    p_goal: input.weeklyMinutesGoal,
    p_sports: input.sports,
    p_slots: toAvailabilitySlots(input.availability),
  });

  if (error) {
    console.error("[setup] save_setup falló", error);
    return { errors: [], saveError: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo." };
  }

  redirect("/");
}
