// Adaptador de Groq (capa gratuita, ADR 0015/0023). API compatible con OpenAI. Sin SDK: un fetch.
import {
  type ChatMessage,
  type ChatProvider,
  type CompletionRequest,
  type CompletionResult,
  ProviderError,
  RateLimitError,
  type RateLimitInfo,
  type RateLimitKind,
  TruncatedError,
} from "./provider";

const URL = "https://api.groq.com/openai/v1/chat/completions";

/**
 * Razonamiento: no lo necesitamos y gasta tokens. Qwen 3.8 acepta reasoning_effort "none"; GPT-OSS solo low/medium/high
 * y no acepta reasoning_format (docs de Groq, "Reasoning", dic 2026). Nunca se muestra al usuario.
 */
const reasoningOptions = (model: string): Record<string, unknown> =>
  model.startsWith("openai/gpt-oss")
    ? { reasoning_effort: "low", include_reasoning: false }
    : model.startsWith("qwen/")
      ? { reasoning_effort: "none", reasoning_format: "hidden" }
      : {};

/**
 * Tope de tokens de respuesta por modelo. Groq reserva `max_completion_tokens` contra el límite de salida por minuto
 * (OTPM): para Qwen en la capa gratuita es 1.000 (medido en la primera corrida de `pnpm eval`, 14 dic 2026), así que
 * pedir 1.024 fallaba siempre con "Request too large". Con 450, un mensaje con tool (dos peticiones) cabe en el minuto,
 * y sobra para 4 frases (las respuestas reales usaron menos de 160 tokens).
 */
export const outputCap = (model: string): number | undefined => (model.startsWith("qwen/") ? 450 : undefined);

const toWire = (m: ChatMessage) => {
  switch (m.role) {
    case "assistant":
      return {
        role: "assistant",
        content: m.content,
        ...(m.toolCalls?.length
          ? { tool_calls: m.toolCalls.map((t) => ({ id: t.id, type: "function", function: { name: t.name, arguments: t.arguments } })) }
          : {}),
      };
    case "tool":
      return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    default:
      return { role: m.role, content: m.content };
  }
};

/** Quita cualquier razonamiento que se haya colado en el texto (también un </think> sin apertura). */
export const stripThinking = (s: string) =>
  s
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, "")
    .replace(/^[\s\S]*<\/think>/, "")
    .trim();

export function groqProvider(apiKey: string, opts: { fetch?: typeof fetch; timeoutMs?: number } = {}): ChatProvider {
  const doFetch = opts.fetch ?? fetch;
  return {
    async complete(req: CompletionRequest): Promise<CompletionResult> {
      let res: Response;
      try {
        res = await doFetch(URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: req.model,
            messages: req.messages.map(toWire),
            ...(req.tools.length
              ? { tools: req.tools.map((t) => ({ type: "function", function: t })), tool_choice: req.toolChoice ?? "auto" }
              : {}),
            max_completion_tokens: Math.min(req.maxTokens, outputCap(req.model) ?? req.maxTokens),
            temperature: 0.3,
            ...reasoningOptions(req.model),
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
        });
      } catch (e) {
        throw new ProviderError(`network: ${(e as Error).message}`);
      }
      // Sin cupo (429), petición sobre el límite de tokens por minuto (413) o modelo sobrecargado (503): probar otro modelo.
      if (res.status === 429 || res.status === 413 || res.status === 503) throw new RateLimitError(req.model, await rateLimitInfo(res));
      if (!res.ok) {
        // Solo el código del error (p. ej. "tool_use_failed": el modelo armó mal la llamada a una tool), no el mensaje,
        // que puede traer texto de la conversación.
        const err = (await res.json().catch(() => null)) as { error?: { code?: unknown; type?: unknown } } | null;
        const code = typeof err?.error?.code === "string" ? err.error.code : typeof err?.error?.type === "string" ? err.error.type : "";
        throw new ProviderError(`http ${res.status}${code ? ` ${code.slice(0, 60)}` : ""}`);
      }
      const body = (await res.json().catch(() => null)) as {
        choices?: {
          finish_reason?: string;
          message?: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] };
        }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      } | null;
      const choice = body?.choices?.[0];
      const msg = choice?.message;
      if (!msg) throw new ProviderError("empty response");
      // Se cortó por largo: la respuesta quedaría a medias (o vacía si el razonamiento se comió los tokens).
      const usage = { inputTokens: body?.usage?.prompt_tokens ?? 0, outputTokens: body?.usage?.completion_tokens ?? 0 };
      if (choice?.finish_reason === "length") throw new TruncatedError(usage);
      return {
        content: stripThinking(msg.content ?? ""),
        toolCalls: (msg.tool_calls ?? []).map((t) => ({ id: t.id, name: t.function.name, arguments: t.function.arguments ?? "{}" })),
        usage,
      };
    },
  };
}

/**
 * Lo que Groq dice de un 429/413/503: el tipo de límite, `retry-after` (segundos, documentado; si falta, el "try again
 * in 39.2s" del mensaje) y el mensaje, que nombra el límite ("tokens per minute (TPM): Limit …"). Se quitan los ids
 * de organización/proyecto/usuario y las URLs.
 */
export async function rateLimitInfo(res: Response): Promise<RateLimitInfo> {
  const body = (await res.json().catch(() => null)) as { error?: { message?: unknown } } | null;
  const raw = typeof body?.error?.message === "string" ? body.error.message : "";
  const detail = raw
    .replace(/organization `?[\w-]+`?/gi, "organization …")
    .replace(/\b(org|proj|user)_[A-Za-z0-9]+/g, "…")
    .replace(/https?:\/\/\S+/g, "")
    .trim()
    .slice(0, 300);
  const header = Number(res.headers.get("retry-after"));
  const inText = Number(/try again in ([\d.]+)s/i.exec(raw)?.[1]);
  const retryAfterS = Number.isFinite(header) && header > 0 ? header : Number.isFinite(inText) && inText > 0 ? inText : undefined;
  const kind: RateLimitKind =
    res.status === 413
      ? "too_large"
      : res.status === 503
        ? "overloaded"
        : /per day|\((TPD|RPD)\)/i.test(raw)
          ? "day"
          : /per minute|\((TPM|RPM)\)/i.test(raw) || (retryAfterS !== undefined && retryAfterS <= 120)
            ? "minute"
            : "unknown";
  return { kind, ...(retryAfterS !== undefined ? { retryAfterS } : {}), ...(detail ? { detail } : {}) };
}
