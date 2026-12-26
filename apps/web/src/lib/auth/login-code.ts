// Entrar con un código por correo (ADR 0025). Puro: limpiar lo que escribe la persona y traducir errores.
// Existe porque en el iPhone, con la app instalada, ir a Google abre una hoja de Safari aparte (con barra y X) y la
// app queda atrapada ahí. El código se escribe dentro de la app: no se sale nunca.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** El correo en minúsculas y sin espacios, o null si no parece un correo. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

/** Solo los dígitos (se puede pegar "123 456"). Supabase manda entre 6 y 10 según la configuración. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.replace(/[\s-]/g, "");
  return /^\d{6,10}$/.test(code) ? code : null;
}

/**
 * Límite de envío de Supabase. Solo le pasa a correos CON cuenta (a los demás no les manda nada), así que se responde
 * EXACTAMENTE igual que siempre, sin aviso: si no, pedir dos veces revelaría qué correos tienen cuenta.
 */
export function isSendRateLimited(code: string | undefined): boolean {
  return code === "over_email_send_rate_limit" || code === "over_request_rate_limit";
}

/** Nuestro límite por correo (ADR 0042): cuenta igual con y sin cuenta, así que avisar no revela nada. */
export const SEND_LIMIT_HINT =
  "Se pidieron varios códigos para ese correo. Si tiene cuenta, usa el último que llegó. Para pedir otro, espera hasta una hora o entra con Google.";

export const VERIFY_LIMIT_ERROR = "Demasiados intentos con ese correo. Espera 15 minutos o entra con Google.";

/** Mensaje en español para un error de Supabase al verificar el código. */
export function verifyCodeError(code: string | undefined): string {
  if (code === "otp_expired" || code === "invalid_credentials") return "El código no es correcto o ya venció. Revísalo o pide uno nuevo.";
  if (code === "over_request_rate_limit") return "Demasiados intentos. Inténtalo más tarde.";
  return "No se pudo verificar el código. Inténtalo de nuevo.";
}

/**
 * Errores de "esa cuenta no existe": no se le dice a quien pide el código (no se revela qué correos tienen cuenta).
 * Con `shouldCreateUser: false`, Supabase responde así para un correo sin cuenta.
 */
export function isUnknownAccount(code: string | undefined): boolean {
  return code === "otp_disabled" || code === "signup_disabled" || code === "user_not_found";
}
