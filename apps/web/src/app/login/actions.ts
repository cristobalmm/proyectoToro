"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export type LoginState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; message: string; email: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Envía un link mágico al correo. Supabase crea la cuenta si no existe. */
export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (!EMAIL_RE.test(email)) {
    return { status: "error", email, message: "Escribe un correo válido, por ejemplo nombre@correo.cl." };
  }

  // La URL de retorno debe estar autorizada en Supabase → Authentication → URL Configuration.
  // Preferimos la URL configurada; si no existe (desarrollo), usamos el host de la request.
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? (host ? `${proto}://${host}` : null);
  if (!origin) {
    return { status: "error", email, message: "La app no tiene configurada su URL. Revisa NEXT_PUBLIC_SITE_URL." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });

  if (error) {
    const message =
      error.status === 429
        ? "Pediste varios links seguidos. Espera unos minutos y vuelve a intentarlo."
        : "No se pudo enviar el link. Revisa que el correo esté bien escrito e inténtalo de nuevo.";
    return { status: "error", email, message };
  }

  return { status: "sent", email };
}
