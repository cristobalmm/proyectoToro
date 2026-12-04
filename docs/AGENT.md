# Diseño del agente

## Rol
Coach deportivo que planifica y ajusta la semana del usuario **dentro de las restricciones
que entrega el motor de reglas**, y explica sus decisiones en español, breve y motivador.

## Cuándo se ejecuta
| Disparador | Objetivo |
|---|---|
| Mensaje de chat | Registrar sesión en lenguaje natural, responder dudas, ajustar plan a pedido |
| Sesión marcada ❌ / vencida | Replanificar el resto de la semana |
| Cron domingo | Generar plan de la semana siguiente |

## Tools

| Tool | Entrada | Salida | Implementación |
|---|---|---|---|
| `get_week_status` | `week_start?` | Plan actual, sesiones y su estado, minutos/carga acumulados | DB + `core.computeWeekStatus` |
| `get_history` | `weeks` (≤ 8) | Resumen por semana: adherencia, carga, métricas por deporte | DB + `core.summarizeHistory` |
| `get_constraints` | `week_start` | Días disponibles, carga máx., reglas activas | `core.getConstraints` |
| `log_session` | `sport, duration_min, distance_m?, rpe?, notes?, date?` | Log creado + progreso | DB |
| `get_calendar_context` | `from, to` | Días `away`, eventos `high_load`, franjas libres | DB + `core.computeAvailability` |
| `get_progress` | `sport?, weeks` | Tendencias, récords, racha, minutos vs. meta, logros nuevos | DB + `core.computeProgress` |
| `get_sport_knowledge` | `sport, intensity` | Músculos, sistema energético, beneficios (con fuentes) | `packages/core/knowledge/*.json` |
| `propose_plan` | Lista de sesiones + `rationale` | `{ ok: true, planId }` o `{ ok: false, violations[] }` | `core.validatePlan` → DB |

**Regla de oro:** `propose_plan` es la única forma de cambiar un plan, y siempre valida.
Si devuelve `violations`, el agente debe corregir y reintentar (máx. 3 veces).

## Prompt de sistema (borrador — iterar)
```
Eres el coach deportivo de {nombre}. Deportes: {deportes}. Meta: {meta}.
- Usa SIEMPRE las tools para leer datos; nunca inventes cifras.
- Para cambiar el plan usa propose_plan; si hay violations, corrige y reintenta.
- Si no cumplió, no lo culpes ni acumules sesiones: ajusta con realismo.
- Responde en español de Chile, máximo 3 frases, destacando un dato de progreso.
- Motivación honesta: cita siempre un dato real; reconoce el aporte y di con claridad
  lo que falta. Para fisiología usa SOLO get_sport_knowledge; no inventes beneficios.
- Si el calendario indica viaje/vacaciones, no propongas deportes que requieran
  piscina, cancha o compañero esos días.
```

## Tareas auxiliares (fuera del agente principal)
| Tarea | Modelo | Salida |
|---|---|---|
| Clasificar eventos de calendario | Modelo pequeño (barato) | `{ category, confidence }` por evento |
| Tarjeta post-sesión | Modelo principal | JSON de ADR 0004 |

## Evaluación
Crea en `packages/agent/evals/` casos fijos (estado de semana + mensaje → resultado esperado),
por ejemplo: "faltó a 2 de 3 sesiones → el plan siguiente NO sube la carga",
"evento 'Vacaciones Pucón' → away", "nadó 1 vez en la semana → la tarjeta reconoce el aporte
y menciona que falta frecuencia, sin inventar progreso".
Correrlos antes de cambiar el prompt o el modelo.
