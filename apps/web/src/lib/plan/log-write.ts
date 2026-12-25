import "server-only";
import { exercisesToSend, type GymDraftErrors } from "@/lib/plan/gym-input";
import { parseLogInput, type LogInput } from "@/lib/plan/log-input";
import { LOG_STALE } from "@/lib/plan/log-messages";
import type { createClient } from "@/lib/supabase/server";

export type CompleteState = {
  ok?: boolean;
  errors?: Partial<Record<"duration" | "distance" | "elevation" | "route" | "intensity", string>>;
  formError?: string;
  /** Filas del gimnasio con problemas (un lugar por fila del formulario). */
  gym?: { errors: (GymDraftErrors | null)[]; formError?: string };
  /** Avisos del plan al guardarlo junto con el registro (nivel informativo). */
  notices?: string[];
  /** Sesión registrada, si al guardar el plan cambió de id. */
  sessionId?: string;
  /** El plan se guardó pero el registro no: la hoja se cierra y Hoy dice esto (reintentar daría un plan viejo). */
  partial?: string;
  at?: number;
};

type Rows = Extract<ReturnType<typeof exercisesToSend>, { kind: "send" }>["rows"];
export type LogForm = { input: LogInput; exercises: Rows | null };

/** ¿Pudo ser exigente? Sin intensidad (natación con metros) vale la planificada, que se mira al revisar el plan. */
export const mayBeHard = (input: LogInput) => input.intensity === "hard" || !input.intensity;

/** Lee y valida el formulario de registro para el deporte que hiciste, antes de guardar nada. */
export function readLogForm(formData: FormData, chosen: string): { ok: true; value: LogForm } | { ok: false; state: CompleteState } {
  const at = Date.now();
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
      ok: false,
      state: {
        ...(input.ok ? {} : { errors: input.errors }),
        ...(ex.kind === "invalid" && ex.gym ? { gym: ex.gym } : {}),
        ...(ex.kind === "invalid" && ex.formError ? { formError: ex.formError } : {}),
        at,
      },
    };
  }
  return { ok: true, value: { input: input.value, exercises: ex.kind === "send" ? ex.rows : null } };
}

/** Guarda el registro (`complete_session`, con la sesión del usuario). Devuelve el error para la hoja, o null. */
export async function writeLog(
  supabase: Awaited<ReturnType<typeof createClient>>,
  target: { sessionId: string; sportId: string },
  { input, exercises }: LogForm,
): Promise<CompleteState | null> {
  const at = Date.now();
  const { error } = await supabase.rpc("complete_session", {
    p_session: target.sessionId,
    p_duration: input.durationMin,
    p_distance: input.distanceM,
    // Solo se envía si hay desnivel: así la llamada es igual a la de antes para los demás deportes.
    ...(input.elevationM !== null ? { p_elevation: input.elevationM } : {}),
    ...(input.routeName !== null ? { p_route_name: input.routeName } : {}),
    p_intensity: input.intensity,
    // Solo si hiciste el plan B: si no, la llamada es igual a la de antes.
    ...(input.sportId !== target.sportId ? { p_sport: input.sportId } : {}),
    ...(exercises !== null ? { p_exercises: exercises } : {}),
  });
  if (error) {
    console.error("[checkin] complete_session", error.code, error.message);
    // Errores de estado (la sesión cambió, incluso de deporte entre la lectura y el guardado) vs. de conexión.
    if (/session (not found|was moved|is from a past week|is in the future)|invalid (route name|elevation|distance|sport)/.test(error.message ?? "")) {
      return { formError: LOG_STALE, at };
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
  return null;
}
