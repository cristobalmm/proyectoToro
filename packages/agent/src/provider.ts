// Interfaz de proveedor de LLM (ADR 0015, 0023): cambiar de proveedor es cambiar un adaptador, no la app.
// Formato de mensajes y tools estilo OpenAI (lo que usa Groq).

export type ToolCall = { id: string; name: string; arguments: string };

export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type CompletionRequest = {
  model: string;
  messages: ChatMessage[];
  tools: ToolSpec[];
  maxTokens: number;
  /** "none" en la última vuelta: el modelo debe responder con lo que ya tiene. */
  toolChoice?: "auto" | "none";
};
export type CompletionResult = {
  content: string;
  toolCalls: ToolCall[];
  usage: { inputTokens: number; outputTokens: number };
};

export interface ChatProvider {
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

/** Se acabó el cupo (429) de ese modelo: probar otro o responder "no disponible". */
export class RateLimitError extends Error {
  constructor(public readonly model: string) {
    super(`rate limited: ${model}`);
  }
}

/** Cualquier otra falla del proveedor (red, 5xx, respuesta rara). */
export class ProviderError extends Error {}

/** La respuesta se cortó por largo: no se muestra a medias. Lleva los tokens que igual se gastaron. */
export class TruncatedError extends ProviderError {
  constructor(public readonly usage: { inputTokens: number; outputTokens: number }) {
    super("truncated");
  }
}
