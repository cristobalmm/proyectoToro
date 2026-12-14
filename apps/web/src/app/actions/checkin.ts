"use server";

import { revalidatePath } from "next/cache";
import { exercisesToSend, type GymDraftErrors } from "@/lib/plan/gym-input";
import { parseLogInput, doneSportOf } from "@/lib/plan/log-input";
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
    return { error: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo." };
  }
  revalidatePath("/");
  return {};
}

export type CompleteState = {
  ok?: boolean;
  errors?: Partial<Record<"duration" | "distance" | "elevation" | "route" | "intensity", string>>;
  formError?: string;
  /** Filas del gimnasio con problemas (un lugar por fila del formulario). */
  gym?: { errors: (GymDraftErrors | null)[]; formError?: string };
  at?: number;
};

/**
 * Registra una sesión como hecha CON sus detalles (ADR 0016). Valida igual que la base (`complete_session`),
 * que además verifica que la sesión sea del usuario, de esta semana y no futura.
 */
export async function completeSession(_prev: CompleteState, formData: FormData): Promise<CompleteState> {
  const at = Date.now();
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const sessionId = formData.get("sessionId");
  if (typeof sessionId !== "string" || !UUID.test(sessionId)) return { formError: "Solicitud inválida.", at };

  const supabase = await createClient();
  // Los deportes posibles salen de la base (RLS: solo sesiones de sus planes): el de la sesión o su plan B
  // (fútbol, ADR 0021). Del formulario solo se acepta elegir uno de esos dos.
  const { data: session } = await supabase.from("planned_sessions").select("sport_id, alt_sport_id").eq("id", sessionId).maybeSingle();
  if (!session) return { formError: STALE, at };
  const chosen = doneSportOf(session.sport_id as string, (session.alt_sport_id as string | null) ?? null, formData.get("sport"));
  if (chosen === null) return { formError: STALE, at };

  const input = parseLogInput({
    sportId: chosen,
    duration: formData.get("duration"),
    distance: formData.get("distance"),
    elevation: formData.get("elevation"),
    route: formData.get("route"),
    intensity: formData.get("intensity"),
  });
  // Gimnasio (ADR 0019, paso 5): las filas se validan de nuevo aquí (lo del navegador no se cree).
  const ex = exercisesToSend({ sportId: chosen, raw: formData.get("exercises"), hadExercises: formData.get("hadExercises") === "1" });
  if (!input.ok || ex.kind === "invalid") {
    return {
      ...(input.ok ? {} : { errors: input.errors }),
      ...(ex.kind === "invalid" && ex.gym ? { gym: ex.gym } : {}),
      ...(ex.kind === "invalid" && ex.formError ? { formError: ex.formError } : {}),
      at,
    };
  }
  const exercises = ex.kind === "send" ? ex.rows : null;

  const { error } = await supabase.rpc("complete_session", {
    p_session: sessionId,
    p_duration: input.value.durationMin,
    p_distance: input.value.distanceM,
    // Solo se envía si hay desnivel: así la llamada es igual a la de antes para los demás deportes.
    ...(input.value.elevationM !== null ? { p_elevation: input.value.elevationM } : {}),
    ...(input.value.routeName !== null ? { p_route_name: input.value.routeName } : {}),
    p_intensity: input.value.intensity,
    // Solo si hiciste el plan B: si no, la llamada es igual a la de antes.
    ...(chosen !== session.sport_id ? { p_sport: chosen } : {}),
    ...(exercises !== null ? { p_exercises: exercises } : {}),
  });
  if (error) {
    console.error("[checkin] complete_session", error.code, error.message);
    // Errores de estado (la sesión cambió, incluso de deporte entre la lectura y el guardado) vs. de conexión.
    if (/session (not found|was moved|is from a past week|is in the future)|invalid (route name|elevation|distance|sport)/.test(error.message ?? "")) {
      revalidatePath("/");
      return { formError: STALE, at };
    }
    // Filas que la base rechazó (no debería pasar: se validan igual antes) o falta la migración 0021.
    if (/invalid exercises|log_exercises_/.test(error.message ?? "")) {
      return { formError: "No se pudieron guardar los ejercicios: revisa las filas e inténtalo de nuevo.", at };
    }
    // PGRST202: la base todavía no conoce p_exercises (falta correr la migración 0021).
    if (exercises !== null && (error.code === "PGRST202" || /p_exercises/.test(error.message ?? ""))) {
      return {
        formError: "Los ejercicios todavía no se pueden guardar (falta actualizar la base). Quita las filas y guarda solo el tiempo por ahora.",
        at,
      };
    }
    return { formError: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.", at };
  }
  revalidatePath("/");
  return { ok: true, at };
}

const STALE = "Esta sesión ya no se puede registrar: cambió el plan o la semana. Cierra y revisa tu plan actualizado.";

