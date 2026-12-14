// Validación de lo que manda el navegador al chat (ADR 0023). Pura, con tests.
export type CoachTurn = { role: "user" | "assistant"; content: string };

export const COACH = {
  /** Mensajes propios por día (cada uno gasta 1–4 peticiones del cupo gratuito de Groq, ~100/día por modelo). */
  DAILY_LIMIT: 40,
  MAX_CHARS: 1000,
  /** Largo máximo de los mensajes anteriores que se reenvían (se recortan). */
  MAX_HISTORY_CHARS: 2000,
  /** Turnos que se envían al modelo (los más recientes). */
  MAX_TURNS: 10,
  MODELS: ["qwen/qwen3.8-27b", "openai/gpt-oss-120b"],
} as const;

/**
 * Lee el cuerpo del POST. null si algo no calza (nunca se le manda al modelo algo sin revisar).
 * El último mensaje (el tuyo) debe tener texto y a lo más MAX_CHARS; los anteriores se recortan, no se rechazan,
 * para que una respuesta larga del coach no deje la conversación inválida. Solo se usan los turnos recientes.
 */
export function parseCoachTurns(body: unknown): CoachTurn[] | null {
  if (!body || typeof body !== "object") return null;
  const raw = (body as { messages?: unknown }).messages;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const turns: CoachTurn[] = [];
  let lastLength = 0;
  for (const m of raw.slice(-COACH.MAX_TURNS)) {
    if (!m || typeof m !== "object") return null;
    const { role, content } = m as { role?: unknown; content?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    const text = content.trim();
    lastLength = text.length;
    turns.push({ role, content: text.slice(0, COACH.MAX_HISTORY_CHARS) });
  }
  if (turns.at(-1)!.role !== "user" || lastLength === 0 || lastLength > COACH.MAX_CHARS) return null;
  // Sin turnos vacíos y partiendo por uno tuyo.
  let recent = turns.filter((t) => t.content !== "");
  while (recent.length && recent[0]!.role !== "user") recent = recent.slice(1);
  return recent;
}
