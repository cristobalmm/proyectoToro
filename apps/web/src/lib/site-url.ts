import { headers } from "next/headers";

/**
 * URL base de la app, para armar URLs de retorno (ej. después de iniciar sesión con Google).
 * - Producción: SOLO NEXT_PUBLIC_SITE_URL (falla cerrado si falta; no confía en headers).
 * - Desarrollo: si falta, usa el host de la request.
 */
export async function siteUrl(): Promise<string | null> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") return null;

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() || "http";
  return host ? `${proto}://${host}` : null;
}
