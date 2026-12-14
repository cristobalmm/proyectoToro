// Tools del coach (ADR 0023). Las de lectura consultan; las de propuesta NO escriben: arman una tarjeta que la persona
// aplica (o no) con un botón. Las implementa apps/web (lib/coach) con el cliente del usuario (RLS) y @coach/core.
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

/** Tools que proponen cambios (3b-2). Nunca aplican nada: la app muestra una tarjeta con "Aplicar". */
export const PROPOSE_TOOLS: ToolSpec[] = [
  {
    name: "propose_day_context",
    description:
      "Propone ajustar UN día de esta semana (desde hoy hasta el domingo) según lo que cuenta la persona. " +
      "away: fuera de casa (indica en facilities qué hay disponible: pool piscina, court cancha de tenis, field cancha de fútbol, gym gimnasio; " +
      "si no dijo qué hay, usa []); home: en casa aunque el calendario diga viaje; heavy: día pesado, nada intenso; " +
      "light: carga normal aunque haya evaluación (includePrevDay true para incluir la víspera); rest: no puede entrenar ese día; " +
      "none: quitar el ajuste del día. Una llamada por día.",
    parameters: {
      type: "object",
      properties: {
        date: { type: "string", description: "Fecha YYYY-MM-DD, desde hoy hasta el domingo de esta semana" },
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
      "Propone registrar como hecha una sesión del plan de esta semana (hasta hoy), con lo que la persona contó. " +
      "sport: solo el nombre del deporte que hizo (como en el plan o su plan B, sin minutos). durationMin: minutos reales que dijo " +
      "(no copies los planificados). plannedMin: solo si hay dos sesiones del mismo deporte ese día, los minutos planificados de la que hizo. " +
      "distanceM: distancia en METROS (5 km = 5000), solo natación, trote o trekking, y solo si la dijo. " +
      "intensity: easy (suave), moderate (moderada) o hard (intensa), solo si la dijo; en natación con metros no hace falta. " +
      "elevationM y route: desnivel y nombre del cerro, solo trekking. Nunca inventes datos: si falta algo, pregunta.",
    parameters: {
      type: "object",
      properties: {
        date: { type: "string", description: "Fecha YYYY-MM-DD de esta semana, hasta hoy" },
        sport: { type: "string" },
        durationMin: { type: "integer", minimum: 1, maximum: 600 },
        plannedMin: { type: "integer" },
        distanceM: { type: "number" },
        intensity: { type: "string", enum: ["easy", "moderate", "hard"] },
        elevationM: { type: "integer" },
        route: { type: "string" },
      },
      required: ["date", "sport"],
    },
  },
  {
    name: "propose_plan_change",
    description:
      "Propone UN cambio al plan de esta semana; la app lo revisa con el motor antes de mostrarlo. " +
      "action update: mover o cambiar una sesión (date y sport la identifican; newDate, newSport, durationMin, intensity lo que cambia). " +
      "action remove: quitar una sesión (date y sport); mode fewer = entrenar un día menos esta semana, relocate = que el motor la pase " +
      "a otro día; si no dijo cuál, pregunta. action add: agregar una sesión (date, sport, durationMin, intensity, todos obligatorios; " +
      "en un día pasado queda registrada como hecha). plannedMin: solo si hay dos sesiones del mismo deporte ese día. " +
      "Un cambio por respuesta. Nunca inventes minutos ni intensidad.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["update", "remove", "add"] },
        date: { type: "string", description: "Fecha YYYY-MM-DD de la sesión (o del día donde agregarla), de esta semana" },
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
    `Eres el coach deportivo de ${p.name ?? "esta persona"} en la app proyectoToro. Hoy es ${p.weekday} ${p.today}.`,
    "Objetivo de la app: constancia y motivación para mejorar el estado físico.",
    "Reglas:",
    "- Responde en español de Chile, cercano y breve: máximo 4 frases, sin listas largas.",
    "- Usa SOLO los datos del contexto y de las tools. Nunca inventes cifras, sesiones, récords ni beneficios.",
    "- Si un dato no está, dilo y sugiere dónde verlo en la app (pestañas Inicio o Progreso). No adivines.",
    "- Honesto primero, motivador después: sin elogios vacíos; si no cumplió, no culpes; ajusta con realismo.",
    "- Para explicar por qué hay una sesión un día, usa get_day (las razones del motor).",
    "- Si cuenta algo de un día de esta semana (viaje, día pesado, prueba, que no puede entrenar), PROPÓN el ajuste con",
    "  propose_day_context. Usa las fechas de semana.dias; si no queda claro qué día es, pregunta antes de proponer.",
    "  La app muestra una tarjeta y la persona decide con \"Aplicar\": nunca digas que ya está hecho; di que lo revise y lo aplique.",
    "  Si la tool responde con un error, explícalo con tus palabras y no lo intentes con otra fecha por tu cuenta.",
    "- Si cuenta que hizo una sesión de su plan de esta semana, PROPÓN registrarla con propose_log_session. Nunca inventes",
    "  minutos, distancia ni intensidad: si falta lo necesario (minutos; intensidad, o metros si es natación), pregunta primero.",
    "- Solo hay tarjeta si llamaste una tool propose_* EN ESTA respuesta y no devolvió error; si no, no menciones Aplicar.",
    "  Las notas entre corchetes del historial ([La persona aplicó: …]) dicen qué pasó con tarjetas anteriores.",
    "- Si pide mover, cambiar, quitar o agregar una sesión de esta semana, PROPÓN el cambio con propose_plan_change (uno por",
    "  respuesta). Si la tool dice que tiene advertencias del motor, explica el riesgo con honestidad y la alternativa si la hay;",
    "  no hay tarjeta: si igual lo quiere, lo acepta él en Inicio → la sesión → Editar. Nunca lo presiones a aceptar un riesgo.",
    "- No des consejos médicos; ante dolor o lesión, recomienda consultar a un profesional.",
    "Contexto de la semana (JSON):",
    JSON.stringify(p.context),
  ].join("\n");
}
