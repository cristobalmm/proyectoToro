import { describe, expect, it } from "vitest";
import { groqProvider, outputCap, rateLimitInfo, stripThinking } from "./groq";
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

describe("rateLimitInfo", () => {
  const res = (status: number, message: string | null, headers: Record<string, string> = {}) =>
    new Response(message === null ? "<html>busy</html>" : JSON.stringify({ error: { message } }), { status, headers });
  it("tope por minuto: retry-after y el mensaje, sin ids ni URLs", async () => {
    const info = await rateLimitInfo(
      res(
        429,
        "Rate limit reached for model `qwen/qwen3.8-27b` in organization `org_01abc` service tier on_demand on tokens per minute (TPM): Limit 6000, Used 5100, Requested 4903. Please try again in 39.2s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing",
        { "retry-after": "39" },
      ),
    );
    expect(info).toMatchObject({ kind: "minute", retryAfterS: 39 });
    expect(info.detail).toContain("tokens per minute (TPM): Limit 6000");
    expect(info.detail).not.toMatch(/org_01abc|https?:/);
  });
  it("sin retry-after usa el 'try again in' del mensaje", async () => {
    expect((await rateLimitInfo(res(429, "requests per minute (RPM): Limit 30. Please try again in 2.5s.")))).toMatchObject({ kind: "minute", retryAfterS: 2.5 });
  });
  it("cupo diario, saturación y petición demasiado grande", async () => {
    expect((await rateLimitInfo(res(429, "on tokens per day (TPD): Limit 200000. Please try again in 7m12s.", { "retry-after": "432" }))).kind).toBe("day");
    expect((await rateLimitInfo(res(503, null))).kind).toBe("overloaded");
    expect((await rateLimitInfo(res(413, "Request too large for model: tokens per minute (TPM): Limit 6000, Requested 7000"))).kind).toBe("too_large");
  });
  it("sin cuerpo útil ni encabezado: desconocido; otros ids también se quitan", async () => {
    expect(await rateLimitInfo(res(429, null))).toEqual({ kind: "unknown" });
    expect((await rateLimitInfo(res(429, "limit for proj_9xYz and user_AB12 per minute"))).detail).toBe("limit for … and … per minute");
  });
  it("a través del proveedor: 429 con encabezado y 503 con HTML lanzan RateLimitError con su tipo", async () => {
    const provider = (r: Response) => groqProvider("k", { fetch: async () => r });
    const req = { model: "m", messages: [{ role: "user" as const, content: "x" }], tools: [], maxTokens: 10 };
    const e429 = await provider(res(429, "tokens per minute (TPM)", { "retry-after": "5" })).complete(req).catch((e) => e);
    expect(e429).toBeInstanceOf(RateLimitError);
    expect(e429.info).toMatchObject({ kind: "minute", retryAfterS: 5 });
    const e503 = await provider(res(503, null)).complete(req).catch((e) => e);
    expect(e503.info.kind).toBe("overloaded");
  });
});

describe("tope de salida y errores", () => {
  const capture = () => {
    const sent: Record<string, unknown>[] = [];
    const ok = new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "hola" } }], usage: {} }));
    const fetch = async (_u: unknown, init?: { body?: unknown }) => {
      sent.push(JSON.parse(String(init?.body)));
      return ok.clone();
    };
    return { sent, fetch };
  };
  it("Qwen pide como máximo 450 tokens de salida (OTPM 1.000 en la capa gratuita); otros modelos, lo pedido", async () => {
    const { sent, fetch } = capture();
    const p = groqProvider("k", { fetch: fetch as typeof globalThis.fetch });
    const req = { messages: [{ role: "user" as const, content: "x" }], tools: [], maxTokens: 1024 };
    await p.complete({ ...req, model: "qwen/qwen3.8-27b" });
    await p.complete({ ...req, model: "openai/gpt-oss-120b" });
    expect(sent.map((b) => b.max_completion_tokens)).toEqual([450, 1024]);
    expect(outputCap("qwen/x")).toBe(450);
  });
  it("un 400 dice su código (no el mensaje)", async () => {
    const res = new Response(JSON.stringify({ error: { code: "tool_use_failed", message: "texto del modelo…" } }), { status: 400 });
    const err = await groqProvider("k", { fetch: async () => res })
      .complete({ model: "m", messages: [{ role: "user", content: "x" }], tools: [], maxTokens: 10 })
      .catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.message).toBe("http 400 tool_use_failed");
  });
});
