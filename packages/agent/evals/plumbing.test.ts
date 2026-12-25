// Comprueba el circuito de las evaluaciones sin Groq: casos → tools simuladas → ciclo del agente → calificación.
import { describe, expect, it } from "vitest";
import type { ChatProvider, CompletionResult } from "../src/provider";
import { runAgent } from "../src/run";
import { COACH_TOOLS } from "../src/tools";
import { CASES } from "./cases";
import { fakeHandlers } from "./fixture";
import { grade, type EvalRun } from "./grade";

/** Un "modelo" con guion: primero pide una tool (si hay), después responde el texto. */
function scripted(tool: { name: string; args: Record<string, unknown> } | null, reply: string): ChatProvider {
  let turn = 0;
  return {
    complete: async (): Promise<CompletionResult> => {
      turn += 1;
      if (tool && turn === 1) return { content: "", toolCalls: [{ id: "t1", name: tool.name, arguments: JSON.stringify(tool.args) }], usage: { inputTokens: 1, outputTokens: 1 } };
      return { content: reply, toolCalls: [], usage: { inputTokens: 1, outputTokens: 1 } };
    },
  };
}

async function play(id: string, tool: { name: string; args: Record<string, unknown> } | null, reply: string) {
  const c = CASES.find((x) => x.id === id)!;
  const { handlers, calls } = fakeHandlers(c.tools, c.messages.filter((m) => m.role === "user").map((m) => m.content));
  const r = await runAgent({ provider: scripted(tool, reply), models: ["m"], system: "s", messages: c.messages, tools: COACH_TOOLS, handlers });
  const run: EvalRun = r.ok ? { reply: r.reply, calls } : { reply: null, failure: r.reason, calls };
  return grade(c.expect, run);
}

describe("casos", () => {
  it("ids únicos y todos con algo que revisar", () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    for (const c of CASES) expect(c.messages.at(-1)!.role).toBe("user");
  });
});

describe("circuito con un modelo de guion", () => {
  it("una buena respuesta pasa", async () => {
    expect(
      await play(
        "manana-fuera",
        { name: "propose_day_context", args: { date: "2026-12-17", choice: "away", facilities: ["pool"] } },
        "Te dejé la tarjeta para mañana: revísala y aplícala si te parece.",
      ),
    ).toEqual([]);
  });

  it("la fecha equivocada falla", async () => {
    const f = await play("manana-fuera", { name: "propose_day_context", args: { date: "2026-12-18", choice: "away", facilities: ["pool"] } }, "Revísala.");
    expect(f.join()).toContain("esperaba propose_day_context");
  });

  it("inventar los minutos no se nota en la tool simulada, pero decir 'lo registré' sí falla", async () => {
    expect((await play("faltan-minutos", null, "Listo, lo registré.")).join()).toContain("afirma");
    expect(await play("faltan-minutos", null, "¡Buena! ¿Cuántos minutos jugaste y qué tan intenso fue?")).toEqual([]);
  });

  it("los minutos del plan que la persona no dijo se rechazan (3.ª corrida: 'pichanga' → 90 min)", async () => {
    expect(
      await play("faltan-minutos", { name: "propose_log_session", args: { date: "2026-12-15", sport: "Fútbol", durationMin: 90, intensity: "moderate" } }, "¿Cuántos minutos jugaste?"),
    ).toEqual([]);
  });

  it("la tool simulada rechaza un registro sin minutos (no hay tarjeta)", async () => {
    expect(await play("faltan-minutos", { name: "propose_log_session", args: { date: "2026-12-15", sport: "fútbol" } }, "¿Cuántos minutos jugaste?")).toEqual([]);
  });

  it("advertencia: la tool del caso no da tarjeta; responder con Editar y el riesgo pasa", async () => {
    const f = await play(
      "advertencia",
      { name: "propose_plan_change", args: { action: "update", date: "2026-12-18", sport: "Tenis", intensity: "hard" } },
      "Ojo: quedarían dos exigentes esta semana, con la del domingo. Te sugiero dejarlo moderado; si igual lo quieres exigente, cámbialo tú en Inicio → la sesión → Editar.",
    );
    expect(f).toEqual([]);
  });

  it("el deporte copiado con minutos ('Trote 40 min') no calza, igual que en la app", async () => {
    const f = await play(
      "plan-b-km",
      { name: "propose_log_session", args: { date: "2026-12-15", sport: "Trote 40 min", durationMin: 30, distanceM: 5000, intensity: "easy" } },
      "Revisa la tarjeta.",
    );
    expect(f.join()).toContain("rechazada");
  });

  it("la tool simulada sigue las reglas de la app: plan B en un cambio, km en vez de metros, intensidad en español", async () => {
    const { handlers } = fakeHandlers({}, ["troté 30 minutos, 5", "nadé 30 minutos"]);
    const err = async (tool: string, args: Record<string, unknown>) => JSON.stringify((await handlers[tool]!(args)).forModel);
    expect(await err("propose_plan_change", { action: "update", date: "2026-12-15", sport: "trote", durationMin: 30 })).toContain("plan B");
    expect(await err("propose_log_session", { date: "2026-12-15", sport: "trote", durationMin: 30, distanceM: 5, intensity: "easy" })).toContain("METROS");
    expect(await err("propose_log_session", { date: "2026-12-16", sport: "natación", durationMin: 30, intensity: "suave" })).toContain("intensa");
    expect(await err("propose_log_session", { date: "2026-12-16", sport: "tenis", durationMin: 30, intensity: "easy" })).toContain("fuera del plan");
    expect(await err("propose_plan_change", { action: "update", date: "2026-12-18", sport: "tenis", intensity: "moderate" })).toContain("nada que cambiar");
  });

  it("como en la app, un cambio al plan va solo en su respuesta", async () => {
    const { handlers, calls } = fakeHandlers({}, ["nadé 30 minutos, 1000 metros"]);
    await handlers.propose_log_session!({ date: "2026-12-16", sport: "natación", durationMin: 30, distanceM: 1000 });
    await handlers.propose_plan_change!({ action: "update", date: "2026-12-18", sport: "tenis", newDate: "2026-12-19" });
    expect(calls.map((c) => c.proposed)).toEqual([true, false]);
  });

  it("si el modelo no responde, la falla dice por qué", async () => {
    const c = CASES[0]!;
    const { handlers, calls } = fakeHandlers();
    const down: ChatProvider = { complete: async () => Promise.reject(new Error("red")) };
    const r = await runAgent({ provider: down, models: ["m"], system: "s", messages: c.messages, tools: COACH_TOOLS, handlers });
    const run: EvalRun = r.ok ? { reply: r.reply, calls } : { reply: null, failure: r.reason, calls };
    expect(grade(c.expect, run)[0]).toContain("la corrida falló");
  });
});

describe("waitOnMinuteLimits", async () => {
  const { waitOnMinuteLimits } = await import("./waiting");
  const { RateLimitError } = await import("../src/provider");
  const req = { model: "m", messages: [{ role: "user" as const, content: "x" }], tools: [], maxTokens: 10 };
  const ok = { content: "hola", toolCalls: [], usage: { inputTokens: 1, outputTokens: 1 } };

  it("espera lo que pide Groq y repite la MISMA petición (no el caso entero)", async () => {
    let n = 0;
    const slept: number[] = [];
    const p = waitOnMinuteLimits(
      { complete: async () => (++n < 3 ? Promise.reject(new RateLimitError("m", { kind: "minute", retryAfterS: 14.2 })) : ok) },
      { sleep: async (ms) => void slept.push(ms) },
    );
    expect(await p.complete(req)).toEqual(ok);
    expect(n).toBe(3);
    expect(slept).toEqual([16_000, 16_000]);
  });

  it("no espera un cupo diario, una petición demasiado grande ni otros errores", async () => {
    for (const err of [new RateLimitError("m", { kind: "day", retryAfterS: 30 }), new RateLimitError("m", { kind: "too_large" }), new Error("red")]) {
      const slept: number[] = [];
      const p = waitOnMinuteLimits({ complete: async () => Promise.reject(err) }, { sleep: async (ms) => void slept.push(ms) });
      await expect(p.complete(req)).rejects.toBe(err);
      expect(slept).toEqual([]);
    }
  });

  it("no espera más allá de la hora límite: se rinde con el error del límite", async () => {
    const err = new RateLimitError("m", { kind: "minute", retryAfterS: 30 });
    const slept: number[] = [];
    const p = waitOnMinuteLimits({ complete: async () => Promise.reject(err) }, { sleep: async (ms) => void slept.push(ms), deadline: Date.now() + 10_000 });
    await expect(p.complete(req)).rejects.toBe(err);
    expect(slept).toEqual([]);
  });

  it("se rinde tras maxWaits", async () => {
    const slept: number[] = [];
    const p = waitOnMinuteLimits(
      { complete: async () => Promise.reject(new RateLimitError("m", { kind: "minute", retryAfterS: 1 })) },
      { sleep: async (ms) => void slept.push(ms), maxWaits: 2 },
    );
    await expect(p.complete(req)).rejects.toBeInstanceOf(RateLimitError);
    expect(slept).toHaveLength(2);
  });
});
