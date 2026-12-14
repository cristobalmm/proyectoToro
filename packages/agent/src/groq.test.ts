import { describe, expect, it } from "vitest";
import { groqProvider, stripThinking } from "./groq";
import { ProviderError, RateLimitError, TruncatedError } from "./provider";

const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("groqProvider", () => {
  it("arma la petición estilo OpenAI y lee texto, tools y uso", async () => {
    let sent: { url: string; init: RequestInit } | null = null;
    const p = groqProvider("KEY", {
      fetch: (async (url: string, init: RequestInit) => {
        sent = { url, init };
        return res(200, {
          choices: [{ message: { content: "Hola", tool_calls: [{ id: "t1", function: { name: "get_day", arguments: '{"date":"2026-12-10"}' } }] } }],
          usage: { prompt_tokens: 100, completion_tokens: 7 },
        });
      }) as unknown as typeof fetch,
    });
    const out = await p.complete({
      model: "qwen/qwen3.8-27b",
      messages: [
        { role: "system", content: "S" },
        { role: "assistant", content: "", toolCalls: [{ id: "x", name: "get_day", arguments: "{}" }] },
        { role: "tool", toolCallId: "x", content: "{}" },
      ],
      tools: [{ name: "get_day", description: "d", parameters: { type: "object" } }],
      maxTokens: 300,
    });
    expect(out).toEqual({
      content: "Hola",
      toolCalls: [{ id: "t1", name: "get_day", arguments: '{"date":"2026-12-10"}' }],
      usage: { inputTokens: 100, outputTokens: 7 },
    });
    expect(sent!.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((sent!.init.headers as Record<string, string>).Authorization).toBe("Bearer KEY");
    const body = JSON.parse(sent!.init.body as string);
    expect(body).toMatchObject({
      model: "qwen/qwen3.8-27b",
      max_completion_tokens: 300,
      reasoning_format: "hidden",
      reasoning_effort: "none",
      tool_choice: "auto",
      tools: [{ type: "function", function: { name: "get_day" } }],
    });
    expect(body.messages[1]).toEqual({
      role: "assistant",
      content: "",
      tool_calls: [{ id: "x", type: "function", function: { name: "get_day", arguments: "{}" } }],
    });
    expect(body.messages[2]).toEqual({ role: "tool", tool_call_id: "x", content: "{}" });
  });

  it("gpt-oss: sin razonamiento en la respuesta; sin tools no manda tool_choice", async () => {
    let body: Record<string, unknown> = {};
    const p = groqProvider("K", {
      fetch: (async (_u: string, init: RequestInit) => {
        body = JSON.parse(init.body as string);
        return res(200, { choices: [{ message: { content: "ok" } }] });
      }) as unknown as typeof fetch,
    });
    await p.complete({ model: "openai/gpt-oss-120b", messages: [{ role: "user", content: "hola" }], tools: [], maxTokens: 10 });
    expect(body.include_reasoning).toBe(false);
    expect(body.reasoning_effort).toBe("low");
    expect(body.reasoning_format).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
  });

  it("429 → RateLimitError; otros errores → ProviderError", async () => {
    const at = (status: number) => groqProvider("K", { fetch: (async () => res(status, {})) as unknown as typeof fetch });
    const req = { model: "m", messages: [{ role: "user" as const, content: "x" }], tools: [], maxTokens: 10 };
    await expect(at(429).complete(req)).rejects.toBeInstanceOf(RateLimitError);
    await expect(at(413).complete(req)).rejects.toBeInstanceOf(RateLimitError);
    await expect(at(503).complete(req)).rejects.toBeInstanceOf(RateLimitError);
    await expect(at(500).complete(req)).rejects.toBeInstanceOf(ProviderError);
    await expect(at(200).complete(req)).rejects.toBeInstanceOf(ProviderError); // sin choices
    const net = groqProvider("K", { fetch: (async () => { throw new Error("offline"); }) as unknown as typeof fetch });
    await expect(net.complete(req)).rejects.toBeInstanceOf(ProviderError);
  });

  it("nunca deja pasar razonamiento entre <think>", () => {
    expect(stripThinking("<think>pienso…</think> Vas bien.")).toBe("Vas bien.");
    expect(stripThinking("<think>sin cerrar")).toBe("");
    expect(stripThinking("pensamiento suelto</think>Respuesta.")).toBe("Respuesta.");
  });
});

describe("groqProvider — cortes", () => {
  it("finish_reason length: falla (no se muestra una respuesta a medias)", async () => {
    const p = groqProvider("K", {
      fetch: (async () => res(200, { choices: [{ finish_reason: "length", message: { content: "Vas bi" } }] })) as unknown as typeof fetch,
    });
    await expect(p.complete({ model: "m", messages: [{ role: "user", content: "x" }], tools: [], maxTokens: 10 })).rejects.toBeInstanceOf(
      TruncatedError,
    );
  });
  it("tool_choice none se respeta cuando hay tools", async () => {
    let body: Record<string, unknown> = {};
    const p = groqProvider("K", {
      fetch: (async (_u: string, init: RequestInit) => {
        body = JSON.parse(init.body as string);
        return res(200, { choices: [{ message: { content: "ok" } }] });
      }) as unknown as typeof fetch,
    });
    await p.complete({ model: "m", messages: [{ role: "user", content: "x" }], tools: [{ name: "t", description: "d", parameters: {} }], toolChoice: "none", maxTokens: 10 });
    expect(body.tool_choice).toBe("none");
  });
});
