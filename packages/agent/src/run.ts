// Ciclo del agente (ADR 0023): el modelo pide tools, la app las ejecuta y le devuelve el resultado, hasta que responde.
// El modelo nunca escribe en la base: las tools leen o proponen; aplicar es siempre un toque del usuario.
import { type ChatMessage, type ChatProvider, ProviderError, RateLimitError, type RateLimitInfo, type ToolSpec, TruncatedError } from "./provider";

export const MAX_ITERATIONS = 4;

/** Resultado de una tool: lo que vuelve al modelo y, opcionalmente, una propuesta para mostrar con "Aplicar". */
export type ToolOutcome = { forModel: unknown; proposal?: unknown };
export type ToolHandler = (args: Record<string, unknown>) => Promise<ToolOutcome>;

export interface AgentRunInput {
  provider: ChatProvider;
  /** En orden de preferencia: si uno se queda sin cupo (429), se usa el siguiente. */
  models: string[];
  system: string;
  /** Conversación previa (sin system), terminando en el mensaje del usuario. */
  messages: ChatMessage[];
  tools: ToolSpec[];
  handlers: Record<string, ToolHandler>;
  maxTokens?: number;
  /** Plazo total (ms): pasado esto no se hacen más peticiones (la función del servidor también tiene tope). */
  deadlineMs?: number;
}

export type AgentRunResult =
  | {
      ok: true;
      reply: string;
      model: string;
      toolsCalled: string[];
      proposals: unknown[];
      inputTokens: number;
      outputTokens: number;
      requests: number;
    }
  | {
      ok: false;
      reason: "unavailable" | "rate_limited" | "too_long";
      requests: number;
      toolsCalled: string[];
      inputTokens: number;
      outputTokens: number;
      /** Con "rate_limited": lo que dijo el proveedor del último límite (cuánto esperar, cuál límite). */
      rateLimit?: RateLimitInfo;
      /** Con "unavailable": qué falló (p. ej. "http 400 tool_use_failed"), para el log y las evaluaciones. */
      error?: string;
    };

const parseArgs = (raw: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(raw || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

export async function runAgent(input: AgentRunInput): Promise<AgentRunResult> {
  const convo: ChatMessage[] = [{ role: "system", content: input.system }, ...input.messages];
  const toolsCalled: string[] = [];
  const proposals: unknown[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let requests = 0;
  let m = 0;
  const deadline = Date.now() + (input.deadlineMs ?? 45_000);
  // Las fallas también informan los tokens gastados (para medir el cupo de verdad).
  let rateLimit: RateLimitInfo | undefined;
  let lastError: string | undefined;
  // Un llamado mal armado por el modelo (Groq: 400 tool_use_failed) suele salir bien al repetirlo: una vez por respuesta.
  let toolUseRetries = 1;
  const fail = (reason: "unavailable" | "rate_limited" | "too_long"): AgentRunResult => ({
    ok: false,
    reason,
    requests,
    toolsCalled,
    inputTokens,
    outputTokens,
    ...(reason === "rate_limited" && rateLimit ? { rateLimit } : {}),
    ...(reason === "unavailable" && lastError ? { error: lastError } : {}),
  });

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    // En la última vuelta las tools siguen declaradas (la conversación ya trae llamadas) pero con tool_choice "none":
    // el modelo tiene que responder con lo que ya tiene.
    const last = i === MAX_ITERATIONS - 1;
    let result;
    for (;;) {
      const model = input.models[m];
      if (model === undefined) return fail("rate_limited");
      if (Date.now() > deadline) return fail("unavailable");
      try {
        requests++;
        result = await input.provider.complete({
          model,
          messages: convo,
          tools: input.tools,
          ...(last ? { toolChoice: "none" as const } : {}),
          maxTokens: input.maxTokens ?? 1024,
        });
        break;
      } catch (e) {
        if (e instanceof RateLimitError) {
          rateLimit = moreUseful(rateLimit, e.info);
          m++;
          continue;
        }
        if (e instanceof TruncatedError) {
          inputTokens += e.usage.inputTokens;
          outputTokens += e.usage.outputTokens;
          return fail("too_long");
        }
        lastError = e instanceof Error ? e.message.slice(0, 120) : "error";
        if (e instanceof ProviderError && /tool_use_failed/.test(e.message) && toolUseRetries > 0) {
          toolUseRetries--;
          continue;
        }
        return fail("unavailable");
      }
    }
    inputTokens += result.usage.inputTokens;
    outputTokens += result.usage.outputTokens;

    // En la última vuelta, si el modelo igual pide tools (no siempre obedece tool_choice "none"), se usa su texto.
    if (result.toolCalls.length === 0 || last) {
      const reply = result.content.trim();
      if (!reply) return fail("unavailable");
      return { ok: true, reply, model: input.models[m]!, toolsCalled, proposals, inputTokens, outputTokens, requests };
    }

    convo.push({ role: "assistant", content: result.content, toolCalls: result.toolCalls });
    for (const call of result.toolCalls) {
      toolsCalled.push(call.name);
      // Solo handlers propios (no "constructor", "toString"… heredados).
      const handler = Object.hasOwn(input.handlers, call.name) ? input.handlers[call.name] : undefined;
      const args = parseArgs(call.arguments);
      let content: unknown;
      if (!handler) content = { error: `tool desconocida: ${call.name}` };
      else if (args === null) content = { error: "argumentos inválidos (se esperaba un objeto JSON)" };
      else {
        try {
          const out = await handler(args);
          content = out.forModel;
          if (out.proposal !== undefined) proposals.push(out.proposal);
        } catch {
          content = { error: "no se pudo leer ese dato ahora" };
        }
      }
      convo.push({ role: "tool", toolCallId: call.id, content: JSON.stringify(content ?? null) });
    }
  }
  return fail("unavailable");
}

/**
 * Entre los límites de varios modelos, el que más le sirve a la persona: basta que se libere uno, así que gana un
 * tope por minuto (y entre esos, la espera más corta) sobre un cupo diario o una saturación.
 */
export function moreUseful(a: RateLimitInfo | undefined, b: RateLimitInfo): RateLimitInfo {
  if (!a) return b;
  const rank = (x: RateLimitInfo) => (x.kind === "minute" ? 0 : x.kind === "overloaded" ? 1 : x.kind === "unknown" ? 2 : 3);
  if (rank(a) !== rank(b)) return rank(a) < rank(b) ? a : b;
  return (b.retryAfterS ?? Infinity) < (a.retryAfterS ?? Infinity) ? b : a;
}
