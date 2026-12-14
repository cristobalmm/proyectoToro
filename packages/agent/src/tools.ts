// Tools del coach (ADR 0023). En 3b-1 solo leen; las que proponen cambios llegan en 3b-2.
// Las implementa apps/web (lib/coach/context.ts) con el cliente del usuario (RLS) y los cálculos de @coach/core.
import type { ToolSpec } from "./provider";

export const READ_TOOLS: ToolSpec[] = [
  {
    name: "get_day",
    description:
      "Sesiones planificadas de un día de esta semana, con su estado y las razones del motor para ese día, deporte, intensidad y duración.",
    parameters: {
      type: "object",
      properties: { date: { type: "string", description: "Fecha YYYY-MM-DD dentro de la semana actual" } },
      required: ["date"],
    },
  },
  {
    name: "get_progress",
    description: "Logros conseguidos, siguientes hitos con lo que falta, récords personales y racha de semanas cumpliendo la meta.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_history",
    description: "Resumen de las últimas N semanas completas: días entrenados contra la meta y minutos por deporte.",
    parameters: {
      type: "object",
      properties: { weeks: { type: "integer", minimum: 1, maximum: 8 } },
      required: ["weeks"],
    },
  },
];

/**
 * Prompt de sistema (ADR 0004, 0023). `context` es un resumen de la semana armado por la app con datos del motor
 * (sin peso ni títulos del calendario), para que el modelo no gaste peticiones pidiéndolo.
 */
export function coachSystemPrompt(p: { name: string | null; today: string; weekday: string; context: unknown }): string {
  return [
    `Eres el coach deportivo de ${p.name ?? "esta persona"} en la app proyectoToro. Hoy es ${p.weekday} ${p.today}.`,
    "Objetivo de la app: constancia y motivación para mejorar el estado físico.",
    "Reglas:",
    "- Responde en español de Chile, cercano y breve: máximo 4 frases, sin listas largas.",
    "- Usa SOLO los datos del contexto y de las tools. Nunca inventes cifras, sesiones, récords ni beneficios.",
    "- Si un dato no está, dilo y sugiere dónde verlo en la app (pestañas Inicio o Progreso). No adivines.",
    "- Honesto primero, motivador después: sin elogios vacíos; si no cumplió, no culpes; ajusta con realismo.",
    "- Para explicar por qué hay una sesión un día, usa get_day (las razones del motor).",
    "- Todavía no puedes cambiar el plan, registrar sesiones ni ajustar días: si te lo piden, explica que pronto podrás",
    "  y mientras tanto indica cómo hacerlo en la app (Inicio → la sesión → Editar, o Ajustes).",
    "- No des consejos médicos; ante dolor o lesión, recomienda consultar a un profesional.",
    "Contexto de la semana (JSON):",
    JSON.stringify(p.context),
  ].join("\n");
}
