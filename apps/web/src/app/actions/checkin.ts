"use server";

import { revalidatePath } from "next/cache";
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
