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
import { waitOnMinuteLimits } from "./waiting";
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
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Totales de la corrida, para ver cuánto cupo gasta.
const totals = { requests: 0, input: 0, output: 0, waitedS: 0 };

describe.skipIf(!key)(`coach con ${MODEL}`, () => {
  // Pausa corta entre casos; si igual se choca con el límite por minuto, se espera y se repite esa petición.
  afterEach(() => sleep(PAUSE_MS));
  afterAll(() => {
    console.log(
      `\nTotal: ${totals.requests} peticiones, ${totals.input}+${totals.output} tokens, ${totals.waitedS} s esperando el límite por minuto.`,
    );
  });

  for (const c of CASES) {
    it(`${c.id}: ${c.what}`, async () => {
      const { handlers, calls } = fakeHandlers(
        c.tools,
        c.messages.filter((m) => m.role === "user").map((m) => m.content),
      );
      const started = Date.now();
      const provider = waitOnMinuteLimits(groqProvider(key!), {
        sleep,
        // Antes del plazo de la corrida (5 min), para que un caso trabado termine como "rate_limited" con su detalle.
        deadline: started + 4.5 * 60_000,
        maxWaits: 4,
        onWait: (s, detail) => {
          totals.waitedS += s;
          // La petición que chocó también cuenta para el cupo por minuto.
          totals.requests += 1;
          console.log(`[${c.id}] límite de Groq (${detail ?? "sin detalle"}): espero ${s} s y repito la petición.`);
        },
      });
      const result: AgentRunResult = await runAgent({
        provider,
        models: [MODEL],
        system: coachSystemPrompt({ name: "Cris", today: TODAY, weekday: WEEKDAY, context: CONTEXT }),
        messages: c.messages,
        tools: COACH_TOOLS,
        handlers,
        // Las esperas por el límite van dentro de cada petición: el plazo total tiene que dejarlas pasar.
        deadlineMs: 5 * 60_000,
      });
      totals.requests += result.requests;
      totals.input += result.inputTokens;
      totals.output += result.outputTokens;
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
    }, 8 * 60_000);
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
