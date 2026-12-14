"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { THEME_COOKIE } from "@/lib/theme-cookie";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // El color de la pantalla de carga es del deporte de esta persona: en un equipo compartido no debe quedar.
  (await cookies()).delete(THEME_COOKIE);
  redirect("/login");
}
