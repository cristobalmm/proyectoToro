// Qué responde el chat cuando el agente no pudo contestar (ADR 0023). Puro, para probarlo y para compartir el texto
// entre la ruta y el navegador.
import type { AgentRunResult } from "@coach/agent";

type Failed = Extract<AgentRunResult, { ok: false }>;
export type FailureError = "too_long" | "busy" | "too_big" | "unavailable";

export interface CoachFailure {
  body: { error: FailureError; retryAfterS?: number };
  status: number;
  /**
   * Si no se gastó nada (Groq rechazó antes de procesar), el mensaje no cuenta para el tope diario: invitar a
   * reintentar y a la vez descontarlo sería injusto.
   */
  release: boolean;
}

/**
 * - too_long: la respuesta se cortó.
 * - busy: tope por minuto (con los segundos, si Groq los dijo) o modelo saturado: se libera solo.
 * - too_big: la conversación sola pasa el tope por minuto: reintentarla igual falla (hay que empezar otra).
 * - unavailable: cupo diario o cualquier otra falla.
 */
export function coachFailure(r: Failed): CoachFailure {
  const release = r.reason === "rate_limited" && r.inputTokens === 0 && r.outputTokens === 0;
  if (r.reason === "too_long") return { body: { error: "too_long" }, status: 503, release: false };
  if (r.reason === "rate_limited") {
    const info = r.rateLimit;
    const s = info?.retryAfterS;
    // "unknown" con espera corta: el adaptador de Groq ya la clasifica como "minute"; queda por si cambia el proveedor.
    if (info?.kind === "minute" || (info?.kind === "unknown" && s !== undefined && s <= 120)) {
      return { body: { error: "busy", ...(s ? { retryAfterS: Math.ceil(s) } : {}) }, status: 429, release };
    }
    if (info?.kind === "overloaded") return { body: { error: "busy" }, status: 503, release };
    if (info?.kind === "too_large") return { body: { error: "too_big" }, status: 413, release };
    return { body: { error: "unavailable" }, status: 503, release };
  }
  return { body: { error: "unavailable" }, status: 503, release: false };
}

/** El texto de "busy", con los segundos si se saben. */
export function busyText(retryAfterS?: number): string {
  const when = retryAfterS ? `en ${retryAfterS} s` : "en un rato";
  return `El coach tiene mucha demanda en este momento. Prueba de nuevo ${when}; tu mensaje quedó arriba.`;
}
