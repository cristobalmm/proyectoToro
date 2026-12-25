// Tools del coach (ADR 0023). Las de lectura consultan; las de propuesta NO escriben: arman una tarjeta que la persona
// aplica (o no) con un botón. Las implementa apps/web (lib/coach) con el cliente del usuario (RLS) y @coach/core.
import type { ToolSpec } from "./provider";

// Descripciones cortas a propósito: tools + prompt + semana van en cada petición, y la capa gratuita de Groq tiene
// tope de tokens de entrada por minuto (7.000 para Qwen al 14 dic 2026). Las reglas generales están en el prompt.
export const READ_TOOLS: ToolSpec[] = [
  {
    name: "get_day",
    description: "Sesiones de un día de esta semana o la pasada, con estado y las razones del motor.",
    parameters: { type: "object", properties: { date: { type: "string", description: "YYYY-MM-DD" } }, required: ["date"] },
  },
  {
    name: "get_progress",
    description: "Logros, próximos hitos (lo que falta), récords y racha de semanas cumpliendo la meta.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_history",
    description: "Últimas N semanas completas: días entrenados vs meta y minutos.",
    parameters: { type: "object", properties: { weeks: { type: "integer", minimum: 1, maximum: 8 } }, required: ["weeks"] },
  },
];

/** Tools que proponen cambios (3b-2). Nunca aplican nada: la app muestra una tarjeta con "Aplicar". */
export const PROPOSE_TOOLS: ToolSpec[] = [
  {
    name: "propose_day_context",
    description:
      "Ajusta un día (hoy a domingo). away: fuera de casa (facilities: lo que hay, o []); home: en casa; heavy: quiere bajar la " +
      "carga (prueba, cansancio, mucho trabajo): nada exigente; light: lo contrario, entrenar normal aunque tenga prueba " +
      "(includePrevDay: también la víspera); rest: no puede entrenar; none: quitar ajuste. " +
      "Una llamada por día.",
    parameters: {
      type: "object",
      properties: {
        date: { type: "string", description: "YYYY-MM-DD" },
        choice: { type: "string", enum: ["away", "home", "heavy", "light", "rest", "none"] },
        facilities: { type: "array", items: { type: "string", enum: ["pool", "court", "field", "gym"] } },
        includePrevDay: { type: "boolean" },
      },
      required: ["date", "choice"],
    },
  },
  {
    name: "propose_log_session",
    description:
      "Registra una sesión que YA hizo (esta semana o la pasada, hasta hoy), esté o no en el plan. sport: nombre del deporte, sin minutos. " +
      "durationMin: los minutos que dijo, no los del plan; distanceM e intensity solo si los dijo. distanceM en METROS " +
      "(5 km = 5000). Natación con metros no necesita intensity. plannedMin: solo si hay 2 del mismo deporte ese día.",
    parameters: {
      type: "object",
      properties: {
        date: { type: "string", description: "YYYY-MM-DD" },
        sport: { type: "string" },
        durationMin: { type: "integer", minimum: 1, maximum: 600 },
        distanceM: { type: "number" },
        intensity: { type: "string", enum: ["easy", "moderate", "hard"] },
        elevationM: { type: "integer", description: "solo trekking" },
        route: { type: "string", description: "cerro, solo trekking" },
        plannedMin: { type: "integer" },
      },
      required: ["date", "sport"],
    },
  },
  {
    name: "propose_plan_change",
    description:
      "Un cambio al plan de esta semana; el motor lo revisa antes. update: mover/cambiar (newDate, newSport, durationMin, intensity). " +
      "remove: quitar (mode fewer = un día menos, relocate = a otro día; si no lo dijo, pregunta). add: agregar (durationMin e " +
      "intensity obligatorios; si ya la hizo, usa propose_log_session). date y sport identifican la sesión. Un cambio por respuesta.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["update", "remove", "add"] },
        date: { type: "string", description: "YYYY-MM-DD" },
        sport: { type: "string" },
        plannedMin: { type: "integer" },
        newDate: { type: "string" },
        newSport: { type: "string" },
        durationMin: { type: "integer", minimum: 1 },
        intensity: { type: "string", enum: ["easy", "moderate", "hard"] },
        mode: { type: "string", enum: ["fewer", "relocate"] },
      },
      required: ["action", "date", "sport"],
    },
  },
];

export const COACH_TOOLS: ToolSpec[] = [...READ_TOOLS, ...PROPOSE_TOOLS];

/**
 * Prompt de sistema (ADR 0004, 0023). `context` es un resumen de la semana armado por la app con datos del motor
 * (sin peso ni títulos del calendario), para que el modelo no gaste peticiones pidiéndolo.
 */
export function coachSystemPrompt(p: { name: string | null; today: string; weekday: string; context: unknown }): string {
  return [
    `Eres el coach deportivo de ${p.name ?? "esta persona"} en la app proyectoToro (constancia y motivación). Hoy: ${p.weekday} ${p.today}.`,
    "- Español de Chile, cercano y breve: máximo 4 frases. No sabes su género: usa formas neutras.",
    "- Usa SOLO el contexto y las tools; nunca inventes cifras, sesiones, récords ni beneficios. Si falta un dato, dilo (ver Inicio o Progreso).",
    "- Honesto primero, motivador después; sin elogios vacíos ni culpas.",
    "- Por qué hay una sesión un día: get_day.",
    "- Si cuenta algo de un día (viaje, día pesado, prueba, no puede), que hizo una sesión (del plan o no), o pide un cambio al plan:",
    "  propón con la tool propose_* que corresponda, directo y sin pedir confirmación (la tarjeta ES la confirmación).",
    "  Fechas: usa semana.dias (la anterior: semanaPasada). Si el día no es claro, pregunta antes de proponer (eso no es pedir confirmación). Si falta un",
    "  dato, pregunta; nunca inventes minutos, distancia ni intensidad.",
    "- Tú no registras ni cambias nada: armas tarjetas y la persona decide con \"Aplicar\".",
    "  Di \"te armo la tarjeta\", no \"lo registro\". Nunca digas que algo ya quedó hecho. Solo hay tarjeta si una propose_* de ESTA respuesta",
    "  no devolvió error; si no, no hables de Aplicar. Si devuelve error, explícalo con tus palabras; si son advertencias del",
    "  motor, di el riesgo y la alternativa, y que si igual lo quiere lo cambia en Inicio → la sesión → Editar. Nunca lo",
    "  presiones. Tras un error o una advertencia no propongas otra fecha ni la alternativa por tu cuenta: solo si te la pide.",
    "- sinMarcar: no se sabe si la hizo. Nunca digas que faltó; si viene al caso, pregunta.",
    "- Las notas [La persona aplicó: …] del historial dicen qué pasó con tarjetas anteriores.",
    "- Nada de consejos médicos: ante dolor o lesión, que consulte a un profesional.",
    "Semana (JSON):",
    JSON.stringify(p.context),
  ].join("\n");
}
