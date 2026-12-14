// Adaptador de Groq (capa gratuita, ADR 0015/0023). API compatible con OpenAI. Sin SDK: un fetch.
import {
  type ChatMessage,
  type ChatProvider,
  type CompletionRequest,
  type CompletionResult,
  ProviderError,
  RateLimitError,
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
            max_completion_tokens: req.maxTokens,
            temperature: 0.3,
            ...reasoningOptions(req.model),
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
        });
      } catch (e) {
        throw new ProviderError(`network: ${(e as Error).message}`);
      }
      // Sin cupo (429), petición sobre el límite de tokens por minuto (413) o modelo sobrecargado (503): probar otro modelo.
      if (res.status === 429 || res.status === 413 || res.status === 503) throw new RateLimitError(req.model);
      if (!res.ok) throw new ProviderError(`http ${res.status}`);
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
