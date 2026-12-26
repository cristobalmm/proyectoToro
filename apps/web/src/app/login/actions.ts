"use server";

import { redirect } from "next/navigation";
import {
  isSendRateLimited,
  isUnknownAccount,
  normalizeCode,
  normalizeEmail,
  SEND_LIMIT_HINT,
  VERIFY_LIMIT_ERROR,
  verifyCodeError,
} from "@/lib/auth/login-code";
import { allowAttempt } from "@/lib/rate-limit";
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

export type CodeState =
  | { step: "email"; email?: string; error?: string }
  | { step: "code"; email: string; error?: string; notice?: string };

/**
 * Entrar con un código por correo (ADR 0025). Un solo formulario con tres intenciones:
 * - "send": pide el código. Solo para cuentas que ya existen (`shouldCreateUser: false`): por correo no se crean
 *   cuentas. Si el correo no tiene cuenta, se responde igual que si la tuviera (no se revela qué correos existen).
 *   El correo trae el código porque la plantilla "Magic link or OTP" de Supabase usa `{{ .Token }}` (ver SETUP).
 * - "verify": verifica el código y entra. La sesión queda en esta ventana (la app instalada, sin pasar por Safari).
 * - "restart": vuelve a pedir el correo.
 */
export async function codeLogin(_prev: CodeState, formData: FormData): Promise<CodeState> {
  const intent = formData.get("intent");
  const typed = typeof formData.get("email") === "string" ? String(formData.get("email")).slice(0, 254) : "";
  // Se devuelve lo escrito: React limpia el formulario al terminar la acción y se perdería.
  if (intent === "restart") return { step: "email", email: typed };
  const email = normalizeEmail(typed);
  if (!email) return { step: "email", email: typed, error: "Escribe un correo válido." };
  const supabase = await createClient();

  if (intent === "verify") {
    const token = normalizeCode(formData.get("code"));
    if (!token) return { step: "code", email, error: "Revisa el código: son solo los números del correo." };
    if (!(await allowAttempt("login_verify", email))) return { step: "code", email, error: VERIFY_LIMIT_ERROR };
    const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (error) return { step: "code", email, error: verifyCodeError(error.code) };
    redirect("/");
  }

  // Antes de preguntarle a Supabase: el límite cuenta igual para correos con y sin cuenta (ADR 0042).
  if (!(await allowAttempt("login_send", email))) return { step: "code", email, notice: SEND_LIMIT_HINT };
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error && !isSendRateLimited(error.code) && !isUnknownAccount(error.code)) {
    // Un envío que falla solo le pasa a correos con cuenta: mostrarlo revelaría cuáles son. Queda en el log.
    console.error("[login] enviar código", error.code ?? error.name);
  }
  return { step: "code", email };
}
