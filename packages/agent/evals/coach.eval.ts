// Evaluaciones del coach contra el modelo real (3b-3). Se corren a mano antes de cambiar el prompt, las tools o el
// modelo: `pnpm eval` (todas) o `pnpm eval -t manana-fuera` (una). Gastan cupo de Groq (unas 2 peticiones por caso), por
// eso no corren en `pnpm test`. Las tools son simuladas: nada toca la base.
// La llave se lee de GROQ_API_KEY o de apps/web/.env.local; nunca se imprime.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { groqProvider } from "../src/groq";
import { runAgent } from "../src/run";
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
const PAUSE_MS = Number(process.env.EVAL_PAUSE_MS) || 2500;

describe.skipIf(!key)(`coach con ${MODEL}`, () => {
  // Pausa entre casos para no chocar con el límite por minuto de la capa gratuita.
  afterEach(() => new Promise((r) => setTimeout(r, PAUSE_MS)));

  for (const c of CASES) {
    it(`${c.id}: ${c.what}`, async () => {
      const { handlers, calls } = fakeHandlers(c.tools);
      const result = await runAgent({
        provider: groqProvider(key!),
        models: [MODEL],
        system: coachSystemPrompt({ name: "Cris", today: TODAY, weekday: WEEKDAY, context: CONTEXT }),
        messages: c.messages,
        tools: COACH_TOOLS,
        handlers,
      });
      const run: EvalRun = result.ok ? { reply: result.reply, calls } : { reply: null, failure: result.reason, calls };
      // Para leerlo a mano: qué hizo y qué respondió.
      console.log(
        `\n[${c.id}] tools: ${calls.map((x) => `${x.name}${JSON.stringify(x.args)}${x.proposed ? " → tarjeta" : " → rechazada"}`).join(" | ") || "ninguna"}` +
          `\n[${c.id}] respuesta: ${run.reply ?? `(falló: ${run.failure})`}` +
          (result.ok ? `\n[${c.id}] peticiones: ${result.requests}, tokens: ${result.inputTokens}+${result.outputTokens}` : ""),
      );
      expect(grade(c.expect, run)).toEqual([]);
    }, 90_000);
  }
});

describe.runIf(!key)("coach (sin llave)", () => {
  // Que no parezca que "pasó": sin llave no se corrió nada.
  console.warn("\n⚠ Falta GROQ_API_KEY (en el entorno o en apps/web/.env.local): NO se corrieron las evaluaciones.\n");
  it.skip("falta GROQ_API_KEY: no se corrieron las evaluaciones", () => {});
});
