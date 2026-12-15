import { describe, expect, it } from "vitest";
import { type ChatProvider, type CompletionRequest, type CompletionResult, ProviderError, RateLimitError, type RateLimitInfo, TruncatedError } from "./provider";
import { MAX_ITERATIONS, runAgent, moreUseful } from "./run";
import { READ_TOOLS } from "./tools";

/** Proveedor falso: responde según una lista de pasos y guarda lo que recibió. */
const fake = (steps: ((req: CompletionRequest) => CompletionResult | Error)[]) => {
  const calls: CompletionRequest[] = [];
  const provider: ChatProvider = {
    async complete(req) {
      calls.push(structuredClone(req));
      const step = steps[Math.min(calls.length - 1, steps.length - 1)]!(req);
      if (step instanceof Error) throw step;
      return step;
    },
  };
  return { provider, calls };
};
const text = (content: string): CompletionResult => ({ content, toolCalls: [], usage: { inputTokens: 10, outputTokens: 5 } });
const call = (name: string, args: unknown, id = "c1"): CompletionResult => ({
  content: "",
  toolCalls: [{ id, name, arguments: typeof args === "string" ? args : JSON.stringify(args) }],
  usage: { inputTokens: 10, outputTokens: 5 },
});
const base = { models: ["a", "b"], system: "SYS", messages: [{ role: "user" as const, content: "¿cómo voy?" }], tools: READ_TOOLS };

describe("runAgent — límites del proveedor", () => {
  it("sin modelos disponibles: rate_limited con lo que dijo el último límite", async () => {
    const infos: Record<string, RateLimitInfo> = { a: { kind: "minute", retryAfterS: 30, detail: "TPM" }, b: { kind: "day", retryAfterS: 900 } };
    const provider: ChatProvider = { complete: async (req) => Promise.reject(new RateLimitError(req.model, infos[req.model])) };
    const r = await runAgent({ provider, models: ["a", "b"], system: "s", messages: [{ role: "user", content: "hola" }], tools: [], handlers: {} });
    // Gana el que se libera antes (el de por minuto), aunque el último haya sido el diario.
    expect(r).toMatchObject({ ok: false, reason: "rate_limited", rateLimit: { kind: "minute", retryAfterS: 30 } });
  });
  it("moreUseful: por minuto gana; entre iguales, la espera más corta", () => {
    expect(moreUseful(undefined, { kind: "day" })).toEqual({ kind: "day" });
    expect(moreUseful({ kind: "day", retryAfterS: 5 }, { kind: "minute", retryAfterS: 50 }).kind).toBe("minute");
    expect(moreUseful({ kind: "minute", retryAfterS: 50 }, { kind: "minute", retryAfterS: 8 }).retryAfterS).toBe(8);
  });
  it("una llamada mal armada (tool_use_failed) se repite una vez; la segunda falla informa el error", async () => {
    let n = 0;
    const flaky: ChatProvider = {
      complete: async () => (++n === 1 ? Promise.reject(new ProviderError("http 400 tool_use_failed")) : { content: "Listo para ayudarte.", toolCalls: [], usage: { inputTokens: 1, outputTokens: 1 } }),
    };
    const ok = await runAgent({ provider: flaky, models: ["a"], system: "s", messages: [{ role: "user", content: "hola" }], tools: [], handlers: {} });
    expect(ok).toMatchObject({ ok: true, requests: 2 });
    const always: ChatProvider = { complete: async () => Promise.reject(new ProviderError("http 400 tool_use_failed")) };
    const bad = await runAgent({ provider: always, models: ["a"], system: "s", messages: [{ role: "user", content: "hola" }], tools: [], handlers: {} });
    expect(bad).toMatchObject({ ok: false, reason: "unavailable", requests: 2, error: "http 400 tool_use_failed" });
  });

  it("otras fallas no traen rateLimit", async () => {
    const provider: ChatProvider = { complete: async () => Promise.reject(new ProviderError("http 500")) };
    const r = await runAgent({ provider, models: ["a"], system: "s", messages: [{ role: "user", content: "hola" }], tools: [], handlers: {} });
    expect(r).toMatchObject({ ok: false, reason: "unavailable", error: "http 500" });
    expect(r).not.toHaveProperty("rateLimit");
  });
});

describe("runAgent", () => {
  it("respuesta directa", async () => {
    const f = fake([() => text("Vas bien: 2 de 3 días.")]);
    const r = await runAgent({ ...base, provider: f.provider, handlers: {} });
    expect(r).toMatchObject({ ok: true, reply: "Vas bien: 2 de 3 días.", model: "a", requests: 1, toolsCalled: [] });
    expect(f.calls[0]!.messages[0]).toEqual({ role: "system", content: "SYS" });
  });

  it("ejecuta la tool, le devuelve el resultado al modelo y sigue", async () => {
    const f = fake([() => call("get_day", { date: "2026-12-10" }), () => text("El jueves toca natación porque…")]);
    const seen: unknown[] = [];
    const r = await runAgent({
      ...base,
      provider: f.provider,
      handlers: { get_day: async (a) => (seen.push(a), { forModel: { sessions: ["natación"] } }) },
    });
    expect(seen).toEqual([{ date: "2026-12-10" }]);
    expect(r).toMatchObject({ ok: true, toolsCalled: ["get_day"], requests: 2, inputTokens: 20, outputTokens: 10 });
    const second = f.calls[1]!.messages;
    expect(second.at(-1)).toEqual({ role: "tool", toolCallId: "c1", content: JSON.stringify({ sessions: ["natación"] }) });
  });

  it("tool desconocida, argumentos inválidos o handler que falla: el modelo recibe un error, la app no se cae", async () => {
    const f = fake([
      () => ({
        content: "",
        toolCalls: [
          { id: "1", name: "borrar_todo", arguments: "{}" },
          { id: "2", name: "get_day", arguments: "no-json" },
          { id: "3", name: "get_progress", arguments: "{}" },
        ],
        usage: { inputTokens: 1, outputTokens: 1 },
      }),
      () => text("Listo."),
    ]);
    const r = await runAgent({
      ...base,
      provider: f.provider,
      handlers: {
        get_day: async () => ({ forModel: {} }),
        get_progress: async () => {
          throw new Error("db");
        },
      },
    });
    expect(r.ok).toBe(true);
    const tools = f.calls[1]!.messages.filter((m) => m.role === "tool").map((m) => JSON.parse((m as { content: string }).content));
    expect(tools).toEqual([
      { error: "tool desconocida: borrar_todo" },
      { error: "argumentos inválidos (se esperaba un objeto JSON)" },
      { error: "no se pudo leer ese dato ahora" },
    ]);
  });

  it("si un modelo se queda sin cupo (429), usa el siguiente", async () => {
    const f = fake([(req) => (req.model === "a" ? new RateLimitError("a", { kind: "minute", retryAfterS: 5 }) : text("Respuesta de b"))]);
    const r = await runAgent({ ...base, provider: f.provider, handlers: {} });
    expect(r).toMatchObject({ ok: true, reply: "Respuesta de b", model: "b", requests: 2 });
  });

  it("sin cupo en todos los modelos, o con otra falla: no disponible", async () => {
    expect(await runAgent({ ...base, provider: fake([(r) => new RateLimitError(r.model)]).provider, handlers: {} })).toMatchObject({
      ok: false,
      reason: "rate_limited",
    });
    expect(await runAgent({ ...base, provider: fake([() => new ProviderError("500")]).provider, handlers: {} })).toMatchObject({
      ok: false,
      reason: "unavailable",
    });
  });

  it("respuesta vacía: no disponible (no se muestra un globo vacío)", async () => {
    expect(await runAgent({ ...base, provider: fake([() => text("   ")]).provider, handlers: {} })).toMatchObject({ ok: false });
  });

  it("no pide tools para siempre: en la última vuelta tool_choice none y, si igual las pide, se usa su texto", async () => {
    const f = fake([() => ({ ...call("get_progress", {}), content: "Con lo que tengo: vas bien." })]);
    let reads = 0;
    const r = await runAgent({ ...base, provider: f.provider, handlers: { get_progress: async () => (reads++, { forModel: {} }) } });
    expect(f.calls).toHaveLength(MAX_ITERATIONS);
    expect(f.calls.at(-1)!.toolChoice).toBe("none");
    expect(f.calls[0]!.toolChoice).toBeUndefined();
    expect(reads).toBe(MAX_ITERATIONS - 1);
    expect(r).toMatchObject({ ok: true, reply: "Con lo que tengo: vas bien." });
  });
  it("si en la última vuelta no hay texto: no disponible", async () => {
    const f = fake([() => call("get_progress", {})]);
    const r = await runAgent({ ...base, provider: f.provider, handlers: { get_progress: async () => ({ forModel: {} }) } });
    expect(r).toMatchObject({ ok: false, reason: "unavailable" });
  });

  it("junta las propuestas que devuelven las tools (para mostrarlas con Aplicar)", async () => {
    const f = fake([() => call("x", {}), () => text("Te propongo esto.")]);
    const r = await runAgent({ ...base, provider: f.provider, handlers: { x: async () => ({ forModel: { ok: true }, proposal: { kind: "demo" } }) } });
    expect(r).toMatchObject({ ok: true, proposals: [{ kind: "demo" }] });
  });
});

describe("runAgent — revisión", () => {
  it("un nombre heredado (constructor) no ejecuta nada; un forModel vacío se manda como null", async () => {
    const f = fake([
      () => ({
        content: "",
        toolCalls: [
          { id: "1", name: "constructor", arguments: "{}" },
          { id: "2", name: "get_progress", arguments: "{}" },
        ],
        usage: { inputTokens: 1, outputTokens: 1 },
      }),
      () => text("ok"),
    ]);
    await runAgent({ ...base, provider: f.provider, handlers: { get_progress: async () => ({ forModel: undefined }) } });
    const tools = f.calls[1]!.messages.filter((m) => m.role === "tool").map((m) => (m as { content: string }).content);
    expect(tools).toEqual([JSON.stringify({ error: "tool desconocida: constructor" }), "null"]);
  });
  it("si el cupo se acaba a mitad de la conversación, sigue con el otro modelo y la misma conversación", async () => {
    let n = 0;
    const f = fake([
      () => call("get_progress", {}),
      (req) => (req.model === "a" ? new RateLimitError("a") : text("Sigo con b")),
    ]);
    const r = await runAgent({ ...base, provider: f.provider, handlers: { get_progress: async () => (n++, { forModel: {} }) } });
    expect(r).toMatchObject({ ok: true, model: "b", reply: "Sigo con b" });
    expect(f.calls.at(-1)!.messages.some((m) => m.role === "tool")).toBe(true);
    expect(n).toBe(1);
  });
  it("respuesta cortada por largo: too_long, con los tokens gastados", async () => {
    const g = fake([() => new TruncatedError({ inputTokens: 300, outputTokens: 1024 })]);
    expect(await runAgent({ ...base, provider: g.provider, handlers: {} })).toMatchObject({
      ok: false,
      reason: "too_long",
      inputTokens: 300,
      outputTokens: 1024,
    });
  });
  it("un ProviderError cualquiera no es too_long", async () => {
    expect(await runAgent({ ...base, provider: fake([() => new ProviderError("length")]).provider, handlers: {} })).toMatchObject({
      reason: "unavailable",
    });
  });
  it("pasado el plazo total no hace más peticiones", async () => {
    const f = fake([() => call("get_progress", {})]);
    const r = await runAgent({ ...base, provider: f.provider, handlers: { get_progress: async () => ({ forModel: {} }) }, deadlineMs: -1 });
    expect(r).toMatchObject({ ok: false, reason: "unavailable" });
    expect(f.calls).toHaveLength(0);
  });
});
