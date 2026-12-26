"use server";

import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { WEIGH_SNOOZE_COOKIE } from "@/lib/body/snooze";
import { confirmsDelete, DELETE_UNKNOWN, DELETE_WORD, removeUser } from "@/lib/delete-account";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient, hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { THEME_COOKIE } from "@/lib/theme-cookie";

export type DeleteState = { ok?: boolean; error?: string };

/**
 * Borra la cuenta de quien tiene la sesión (ADR 0043). El id sale SIEMPRE de la sesión, nunca del formulario.
 * Al borrar el usuario, la base borra en cascada su perfil y todo lo que cuelga de él, en una sola transacción.
 */
export async function deleteAccount(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  if (!isSupabaseConfigured() || !hasSecretKey()) return { error: "Vista previa: conecta Supabase para borrar la cuenta." };
  if (!confirmsDelete(formData.get("confirm"))) return { error: `Escribe ${DELETE_WORD} para confirmar.` };

  const supabase = await createClient();
  const {
    data: { user },
    error: sessionError,
  } = await supabase.auth.getUser();
  // Supabase no respondió: mandar a /login parecería que la cuenta se borró.
  if (!user && isAuthRetryableFetchError(sessionError)) return { error: "No pudimos comprobar tu sesión. No se borró nada: inténtalo de nuevo." };
  if (!user) redirect("/login");

  const outcome = await removeUser(createAdminClient().auth.admin, user.id);
  if (outcome === "kept") return { error: "No se pudo borrar tu cuenta. Sigue como estaba: inténtalo de nuevo." };
  if (outcome === "unknown") return { error: DELETE_UNKNOWN };

  // La cuenta ya no existe: solo falta quitar la sesión y las cookies de este navegador.
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  const jar = await cookies();
  jar.delete(THEME_COOKIE);
  jar.delete(WEIGH_SNOOZE_COOKIE);
  return { ok: true };
}
