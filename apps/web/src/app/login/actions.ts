"use server";

import { redirect } from "next/navigation";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/server";

/**
 * Inicia sesión con Google (ADR 0009).
 * Supabase arma la URL de Google; al volver, /auth/callback cambia el código por una sesión.
 */
export async function signInWithGoogle() {
  const origin = await siteUrl();
  if (!origin) {
    console.error("[login] Falta NEXT_PUBLIC_SITE_URL en producción");
    redirect("/login?error=config");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback` },
  });

  if (error || !data.url) redirect("/login?error=google");
  redirect(data.url);
}
