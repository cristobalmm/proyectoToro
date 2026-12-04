// Definición de tools para la Claude API (tool use).
// La implementación de cada handler vive en apps/web (tiene acceso a DB)
// y delega los cálculos a @coach/core. Ver docs/AGENT.md.

export const tools = [
  {
    name: "get_week_status",
    description:
      "Devuelve el plan de la semana, el estado de cada sesión y minutos/carga acumulados.",
    input_schema: {
      type: "object",
      properties: { week_start: { type: "string", description: "Lunes YYYY-MM-DD; por defecto la semana actual" } },
    },
  },
  {
    name: "get_history",
    description: "Resumen de las últimas N semanas: adherencia, carga y métricas por deporte.",
    input_schema: {
      type: "object",
      properties: { weeks: { type: "integer", minimum: 1, maximum: 8 } },
      required: ["weeks"],
    },
  },
  {
    name: "get_constraints",
    description: "Días disponibles, carga máxima permitida y reglas activas para replanificar.",
    input_schema: {
      type: "object",
      properties: { from_date: { type: "string" } },
      required: ["from_date"],
    },
  },
  {
    name: "log_session",
    description: "Registra una sesión realizada por el usuario.",
    input_schema: {
      type: "object",
      properties: {
        sport: { type: "string", enum: ["swimming", "tennis"] },
        duration_min: { type: "integer", minimum: 1 },
        distance_m: { type: "integer" },
        rpe: { type: "integer", minimum: 1, maximum: 10 },
        date: { type: "string" },
        notes: { type: "string" },
      },
      required: ["sport", "duration_min"],
    },
  },
  {
    name: "propose_plan",
    description:
      "Propone sesiones para el resto de la semana. Se valida contra las reglas; si hay violations, corrige y reintenta.",
    input_schema: {
      type: "object",
      properties: {
        sessions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              date: { type: "string" },
              sport: { type: "string" },
              duration_min: { type: "integer" },
              distance_m: { type: "integer" },
              intensity: { type: "string", enum: ["easy", "moderate", "hard"] },
            },
            required: ["date", "sport", "duration_min", "intensity"],
          },
        },
        rationale: { type: "string", description: "Explicación breve para el usuario" },
      },
      required: ["sessions", "rationale"],
    },
  },
] as const;

export type ToolName = (typeof tools)[number]["name"];
