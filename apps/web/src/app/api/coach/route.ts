import { COACH_TOOLS, coachSystemPrompt, groqProvider, runAgent } from "@coach/agent";
import { NextResponse } from "next/server";
import { loadCoachData } from "@/lib/coach/context";
import { coachFailure } from "@/lib/coach/failure";
import { COACH, parseCoachTurns } from "@/lib/coach/messages";
import { dayLabel, finalProposals, type CoachProposal } from "@/lib/coach/proposals";
import { isSupabaseConfigured } from "@/lib/env";
import { todayIn, weekdayNameEs } from "@/lib/plan/dates";
import { addDays, weekStartOf } from "@coach/core";
import { ensureWeekPlan } from "@/lib/plan/plan-service";
import { createAdminClient, hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type CoachError = "invalid" | "unauthorized" | "not_configured" | "daily_limit" | "no_data" | "unavailable" | "too_long" | "busy" | "too_big";

/** Tope de la función en Vercel: el ciclo del agente tiene su propio plazo (45 s), así la reserva nunca queda colgada. */
export const maxDuration = 60;
export type CoachResponse =
  | { reply: string; proposals?: CoachProposal[] }
  /** busy: Groq está al tope por minuto o saturado; `retryAfterS` según Groq, si lo dijo (lib/coach/failure.ts). */
  | { error: CoachError; retryAfterS?: number };

/** Tamaño máximo del cuerpo (10 turnos de hasta 2.000 caracteres sobran con esto). */
const MAX_BODY = 64 * 1024;

const json = (body: CoachResponse, status = 200) => NextResponse.json(body, { status });

/**
 * Chat del coach (ADR 0023): responde con los datos de tu semana y puede PROPONER cambios (tarjetas). Nunca escribe
 * en la base: aplicar una propuesta es otra llamada, a la misma acción que usan los botones de Inicio.
 */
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
    return json({ reply: "Vista previa: aquí respondería el coach con los datos de tu semana. Así se ve una propuesta:", proposals: [previewProposal()] });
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

  // Igual que Inicio y editPlan: primero se pone el plan al día (adaptación diaria, calendario). Así el contexto y la
  // prueba de un cambio al plan son sobre el plan que va a ver "Aplicar". Si falla, se sigue con el que hay.
  // Sin la zona horaria no se adivina "hoy" (podría ser otra semana): se sigue con el plan que hay.
  const { data: tzRow, error: tzError } = await supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle();
  if (!tzError && tzRow) {
    await ensureWeekPlan(user.id, todayIn(tzRow.timezone)).catch((e) => console.error("[coach] poner el plan al día", e instanceof Error ? e.message : e));
  }

  const data = await loadCoachData(
    supabase,
    user.id,
    turns.filter((t) => t.role === "user").map((t) => t.content),
  );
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
    tools: COACH_TOOLS,
    handlers: data.handlers,
    deadlineMs: 45_000,
  });

  const failure = result.ok ? null : coachFailure(result);
  if (failure?.release) {
    // Groq lo rechazó sin procesarlo: no cuenta para el tope diario (la persona va a reintentar). Queda en el log
    // qué límite fue (sin el mensaje de Groq), para saber cuánto pasa.
    if (!result.ok) console.warn("[coach] rate_limited", result.rateLimit?.kind ?? "sin tipo", result.rateLimit?.retryAfterS ?? "");
    await release();
    return json(failure.body, failure.status);
  }

  // Registro de la ejecución en la fila reservada (sin el texto de la conversación). Lo escribe el servidor (ADR 0008).
  const { error } = await admin
    .from("agent_runs")
    .update({
      model: result.ok ? result.model : "none",
      input_tokens: result.inputTokens,
      output_tokens: result.outputTokens,
      tools_called: result.toolsCalled,
      latency_ms: Date.now() - started,
      // Solo el motivo y el código de Groq (p. ej. "unavailable: http 400 tool_use_failed"), nunca texto de la conversación.
      error: result.ok ? null : result.error ? `${result.reason}: ${result.error}` : result.reason,
    })
    .eq("id", reserved.id);
  if (error) console.error("[coach] registrar ejecución", error);

  if (result.ok) {
    const proposals = finalProposals(result.proposals);
    return json(proposals.length ? { reply: result.reply, proposals } : { reply: result.reply });
  }
  return json(failure!.body, failure!.status);
}

/** Tarjeta de ejemplo para la vista previa (aplicarla responde que falta conectar Supabase). */
function previewProposal(): CoachProposal {
  const today = todayIn(null);
  const tomorrow = addDays(today, 1);
  // El domingo, "mañana" ya es otra semana: se usa hoy.
  const date = tomorrow > addDays(weekStartOf(today), 6) ? today : tomorrow;
  return {
    kind: "day_context",
    date,
    choice: "away",
    facilities: ["pool"],
    includePrevDay: false,
    title: `${dayLabel(date, today)}: Fuera de casa, hay piscina`,
    detail: "Solo deportes que se puedan hacer donde estés. Al aplicarlo, tu plan se ajusta desde hoy.",
  };
}
