"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { replanWeek } from "@/lib/plan/plan-service";
import { createClient } from "@/lib/supabase/server";
import { hasSecretKey } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/plan/dates";

export type ProgressionResult = { ok: true; replanned: boolean } | { error: string };

const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);

/** Aplica una sugerencia de progresión aceptada (ADR 0021, P4b). La base valida el paso y que el valor no cambió. */
export async function applyProgression(raw: unknown): Promise<ProgressionResult> {
  const s = (raw ?? {}) as Record<string, unknown>;
  const direction = s.direction === "up" || s.direction === "down" ? s.direction : null;
  const change = s.change === "minutes" || s.change === "days" ? s.change : null;
  const sportId = typeof s.sportId === "string" && s.sportId ? s.sportId : null;
  if (!direction || !change || !isInt(s.from) || !isInt(s.to) || (change === "minutes") !== (sportId !== null)) {
    return { error: "No se pudo aplicar el cambio. Recarga la página." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("apply_progression", {
    p_direction: direction,
    p_change: change,
    p_sport: sportId,
    p_from: s.from,
    p_to: s.to,
  });
  if (error) {
    console.error("[progresion] no se pudo aplicar", error);
    return {
      error: /progression_changed/.test(error.message)
        ? "Tu meta o tu duración cambiaron mientras tanto: recarga la página para ver la sugerencia actualizada."
        : /invalid progression/.test(error.message) || error.code === "23514"
          ? "Este cambio ya no es válido. Recarga la página."
          : "No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.",
    };
  }
  revalidatePath("/", "layout");

  // Con la meta o la duración nueva, el plan se rehace desde hoy (como al cambiar tus ajustes).
  // Si no se pudo (sin secret key o el plan nuevo no pasa la validación), el cambio igual queda y se ve en el próximo plan.
  let replanned = false;
  if (hasSecretKey()) {
    const { data: profile } = await supabase.from("profiles").select("timezone").single();
    try {
      await replanWeek(user.id, todayIn(profile?.timezone));
      replanned = true;
    } catch (e) {
      console.error("[progresion] no se pudo replanificar", e);
    }
  }
  return { ok: true, replanned };
}
