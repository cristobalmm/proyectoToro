import type { ToolName } from "./tools";

export type ToolHandlers = Record<ToolName, (input: unknown) => Promise<unknown>>;

export interface AgentRunInput {
  userId: string;
  trigger: "chat" | "skipped_session" | "weekly_cron";
  userMessage?: string;
  handlers: ToolHandlers;
}

export interface AgentRunResult {
  reply: string;
  toolsCalled: ToolName[];
  inputTokens: number;
  outputTokens: number;
  validationFailures: number;
}

/**
 * Loop de tool use:
 * 1. Enviar system prompt + mensaje + tools a la Claude API.
 * 2. Mientras stop_reason === "tool_use": ejecutar handlers, devolver tool_result.
 * 3. Cortar a los MAX_ITERATIONS; contar violations de propose_plan.
 * 4. Retornar respuesta final + métricas para agent_runs.
 */
export const MAX_ITERATIONS = 8;

export async function runAgent(input: AgentRunInput): Promise<AgentRunResult> {
  // TODO(fase 3): implementar con @anthropic-ai/sdk (modelo en process.env.ANTHROPIC_MODEL)
  throw new Error("not implemented");
}
