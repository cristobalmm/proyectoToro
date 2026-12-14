import { coachSystemPrompt, groqProvider, READ_TOOLS, runAgent } from "@coach/agent";
import { NextResponse } from "next/server";
import { loadCoachData } from "@/lib/coach/context";
import { COACH, parseCoachTurns } from "@/lib/coach/messages";
import { isSupabaseConfigured } from "@/lib/env";
import { weekdayNameEs } from "@/lib/plan/dates";
import { createAdminClient, hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type CoachError = "invalid" | "unauthorized" | "not_configured" | "daily_limit" | "no_data" | "unavailable" | "too_long";

/** Tope de la función en Vercel: el ciclo del agente tiene su propio plazo (45 s), así la reserva nunca queda colgada. */
export const maxDuration = 60;
export type CoachResponse = { reply: string } | { error: CoachError };

/** Tamaño máximo del cuerpo (10 turnos de hasta 2.000 caracteres sobran con esto). */
const MAX_BODY = 64 * 1024;

const json = (body: CoachResponse, status = 200) => NextResponse.json(body, { status });

/** Chat del coach (ADR 0023): responde preguntas con los datos de tu semana. Nunca escribe en la base. */
export async function POST(req: Request) {
  // Solo JSON (un POST "text/plain" desde otro sitio no pasa) y de tamaño acotado.
  if (!req.headers.get("content-type")?.includes("application/json")) return json({ error: "invalid" }, 415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "invalid" }, 413);
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY) return json({ error: "invalid" }, 413);
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {}
  const turns = parseCoachTurns(parsed);
  if (!turns) return json({ error: "invalid" }, 400);

  // Vista previa (sin Supabase): una respuesta fija, sin llamar a ningún modelo.
  if (!isSupabaseConfigured()) {
    return json({ reply: "Vista previa: aquí respondería el coach con los datos de tu semana. Conecta Supabase y la llave de Groq para probarlo de verdad." });
  }
  const apiKey = process.env.GROQ_API_KEY;
  // Sin la secret key no se puede registrar cada mensaje y el tope diario no funcionaría: el chat no se ofrece.
  if (!apiKey || !hasSecretKey()) return json({ error: "not_configured" }, 503);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);

  // Tope propio (últimas 24 h) para no agotar el cupo gratuito. Primero se reserva el lugar (una fila "pending" en
  // agent_runs, la escribe el servidor) y después se cuenta incluyéndola: dos mensajes en paralelo no pueden pasar
  // los dos por el último cupo (en el peor caso ambos se rechazan, nunca se pasa del tope).
  const admin = createAdminClient();
  const { data: reserved, error: reserveError } = await admin
    .from("agent_runs")
    .insert({ user_id: user.id, trigger: "chat", model: "pending", error: "pending" })
    .select("id")
    .single();
  if (reserveError || !reserved) {
    console.error("[coach] reservar", reserveError);
    return json({ error: "unavailable" }, 503);
  }
  const release = async () => {
    // Si no se pudo borrar, la fila queda "pending" y cuenta para el tope (falla del lado seguro), pero queda en el log.
    const { error } = await admin.from("agent_runs").delete().eq("id", reserved.id);
    if (error) console.error("[coach] liberar reserva", error);
  };
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count, error: countError } = await admin
    .from("agent_runs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("trigger", "chat")
    .gte("created_at", since);
  if (countError || count === null) {
    console.error("[coach] contar mensajes", countError);
    await release();
    return json({ error: "unavailable" }, 503);
  }
  if (count > COACH.DAILY_LIMIT) {
    await release();
    return json({ error: "daily_limit" }, 429);
  }

  const data = await loadCoachData(supabase, user.id);
  if (!data) {
    await release();
    return json({ error: "no_data" }, 503);
  }

  const started = Date.now();
  const result = await runAgent({
    provider: groqProvider(apiKey),
    models: [...COACH.MODELS],
    system: coachSystemPrompt({ name: data.name, today: data.today, weekday: weekdayNameEs(data.today), context: data.context }),
    messages: turns,
    tools: READ_TOOLS,
    handlers: data.handlers,
    deadlineMs: 45_000,
  });

  // Registro de la ejecución en la fila reservada (sin el texto de la conversación). Lo escribe el servidor (ADR 0008).
  const { error } = await admin
    .from("agent_runs")
    .update({
      model: result.ok ? result.model : "none",
      input_tokens: result.inputTokens,
      output_tokens: result.outputTokens,
      tools_called: result.toolsCalled,
      latency_ms: Date.now() - started,
      error: result.ok ? null : result.reason,
    })
    .eq("id", reserved.id);
  if (error) console.error("[coach] registrar ejecución", error);

  if (result.ok) return json({ reply: result.reply });
  return result.reason === "too_long" ? json({ error: "too_long" }, 503) : json({ error: "unavailable" }, 503);
}
