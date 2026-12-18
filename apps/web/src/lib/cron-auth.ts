import { timingSafeEqual } from "node:crypto";

/**
 * ¿La petición trae el secreto de las tareas programadas (`Authorization: Bearer $CRON_SECRET`, como las llama
 * Vercel)? Falla cerrado si el secreto no está configurado o es corto. Compara en tiempo constante.
 */
export function isCronAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
