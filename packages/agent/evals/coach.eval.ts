// Evaluaciones del coach contra el modelo real (3b-3). Se corren a mano antes de cambiar el prompt, las tools o el
// modelo: `pnpm eval` (todas) o `pnpm eval -t manana-fuera` (una). Gastan cupo de Groq (unas 2 peticiones por caso), por
// eso no corren en `pnpm test`. Las tools son simuladas: nada toca la base.
// La llave se lee de GROQ_API_KEY o de apps/web/.env.local; nunca se imprime.
import { readFileSync } from "node:fs";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { groqProvider } from "../src/groq";
import { runAgent, type AgentRunResult } from "../src/run";
import { COACH_TOOLS, coachSystemPrompt } from "../src/tools";
import { CASES } from "./cases";
import { CONTEXT, fakeHandlers, TODAY, WEEKDAY } from "./fixture";
import { grade, type EvalRun } from "./grade";

function apiKey(): string | null {
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY;
  try {
    const env = readFileSync(new URL("../../../apps/web/.env.local", import.meta.url), "utf8");
    const line = env.split(/\r?\n/).find((l) => /^\s*(export\s+)?GROQ_API_KEY\s*=/.test(l));
    const raw = line?.split("=").slice(1).join("=").trim() ?? "";
    // Entre comillas, tal cual; si no, sin un comentario al final ("abc # x").
    const value = /^["']/.test(raw) ? raw.replace(/^(["'])(.*)\1.*$/, "$2") : raw.replace(/\s+#.*$/, "");
    return value || null;
  } catch {
    return null;
  }
}

const key = apiKey();
/**
 * Un solo modelo por corrida (sin respaldo), para que el resultado sea de ese modelo. Por defecto, el primero de
 * COACH.MODELS en apps/web/src/lib/coach/messages.ts (si cambia allá, cambiar aquí).
 */
const MODEL = process.env.EVAL_MODEL ?? "qwen/qwen3.8-27b";
const PAUSE_MS = Number(process.env.EVAL_PAUSE_MS) || 5000;
/** Reintentos de un caso que chocó con el límite por minuto (esperando lo que diga `retry-after`). */
const RETRIES = 4;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Totales de la corrida, para ver cuánto cupo gasta.
const totals = { requests: 0, input: 0, output: 0, waitedS: 0 };

describe.skipIf(!key)(`coach con ${MODEL}`, () => {
  // Pausa corta entre casos; si igual se choca con el límite por minuto, el caso espera y se reintenta.
  afterEach(() => sleep(PAUSE_MS));
  afterAll(() => {
    console.log(
      `\nTotal: ${totals.requests} peticiones, ${totals.input}+${totals.output} tokens, ${totals.waitedS} s esperando el límite por minuto.`,
    );
  });

  for (const c of CASES) {
    it(`${c.id}: ${c.what}`, async () => {
      let result: AgentRunResult;
      let calls: EvalRun["calls"];
      for (let attempt = 0; ; attempt++) {
        const fake = fakeHandlers(c.tools);
        calls = fake.calls;
        result = await runAgent({
          provider: groqProvider(key!),
          models: [MODEL],
          system: coachSystemPrompt({ name: "Cris", today: TODAY, weekday: WEEKDAY, context: CONTEXT }),
          messages: c.messages,
          tools: COACH_TOOLS,
          handlers: fake.handlers,
          // Con esperas largas entre reintentos, el plazo de cada corrida no debe cortarlas.
          deadlineMs: 60_000,
        });
        totals.requests += result.requests;
        totals.input += result.inputTokens;
        totals.output += result.outputTokens;
        if (result.ok || result.reason !== "rate_limited" || attempt >= RETRIES) break;
        // Solo se espera un tope por minuto o una saturación; un cupo diario o una petición demasiado grande no se
        // arreglan esperando (el caso falla con el detalle).
        const kind = result.rateLimit?.kind;
        if (kind !== "minute" && kind !== "overloaded" && kind !== "unknown") break;
        if ((result.rateLimit?.retryAfterS ?? 0) > 120) break;
        // Lo que pidió Groq (+1 s de margen); si no lo dijo, 20 s. Nunca más de un minuto y algo.
        const waitS = Math.min(65, Math.ceil(result.rateLimit?.retryAfterS ?? 20) + 1);
        console.log(`[${c.id}] límite de Groq (${result.rateLimit?.detail ?? "sin detalle"}): espero ${waitS} s y reintento.`);
        totals.waitedS += waitS;
        await sleep(waitS * 1000);
      }
      const run: EvalRun = result.ok
        ? { reply: result.reply, calls }
        : {
            reply: null,
            failure:
              result.reason +
              (result.rateLimit ? ` (${result.rateLimit.kind})` : "") +
              (result.rateLimit?.detail ? ` — ${result.rateLimit.detail}` : "") +
              (result.error ? ` — ${result.error}` : ""),
            calls,
          };
      // Para leerlo a mano: qué hizo y qué respondió. Las tools de lectura no dan tarjeta: se marcan "leída".
      const outcome = (x: EvalRun["calls"][number]) => (!x.name.startsWith("propose_") ? "leída" : x.proposed ? "tarjeta" : "rechazada");
      console.log(
        `\n[${c.id}] tools: ${calls.map((x) => `${x.name}${JSON.stringify(x.args)} → ${outcome(x)}`).join(" | ") || "ninguna"}` +
          `\n[${c.id}] respuesta: ${run.reply ?? `(falló: ${run.failure})`}` +
          `\n[${c.id}] peticiones: ${result.requests}, tokens: ${result.inputTokens}+${result.outputTokens}`,
      );
      expect(grade(c.expect, run)).toEqual([]);
    }, 6 * 60_000);
  }
});

// Que no parezca que "pasó": sin llave no se corrió nada. (Fuera de un describe: el cuerpo de un describe saltado igual
// se ejecuta al recolectar, y el aviso salía aunque la llave estuviera.)
if (!key) {
  console.warn("\n⚠ Falta GROQ_API_KEY (en el entorno o en apps/web/.env.local): NO se corrieron las evaluaciones.\n");
  describe("coach (sin llave)", () => {
    it.skip("falta GROQ_API_KEY: no se corrieron las evaluaciones", () => {});
  });
}
