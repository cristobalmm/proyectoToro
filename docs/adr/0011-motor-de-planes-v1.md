# ADR 0011 — Motor de planes v1 (sin IA) y política de validación

**Estado:** Aceptado

## Contexto
La fase 1 necesita un plan semanal real antes de que exista el agente (fase 3).
Regla central del proyecto: un plan solo se guarda si pasa `validatePlan()`.

## Decisión

### Generación (`generatePlan`)
- Cubre lo que falta de la meta semanal, **una sesión por día**, alternando deportes.
- Si un solo deporte cubre lo que falta, elige el más corto que lo cubra (no dos sesiones si basta una).
- Reparte las sesiones según el **calendario**, maximizando la separación entre días de entrenamiento.
- Respeta días de descanso y la carga máxima. Si un deporte excede la carga que queda, prueba uno más liviano.
- Si no alcanza, planifica menos y la app lo dice con honestidad (`weekOutlook`).
- Recibe las sesiones existentes de la semana y calcula su carga con **la misma fórmula** que `validatePlan`.

### Validación (`validatePlan`), la única puerta de entrada
1. **Forma:** restricciones válidas (semana que parte en lunes, carga finita) y sesiones con fecha real,
   intensidad, estado y duración válidos. Nada mal formado pasa.
2. **Disponibilidad:** desde hoy, solo en días con horario.
3. **Reglas de la semana:** días de descanso, días intensos seguidos (incluida la racha de la semana
   anterior), carga máxima y tope diario (2 sesiones o 180 minutos).
4. **El pasado es contexto, no bloqueo:** si lo ya ocurrido viola una regla, se acepta un plan que
   no agregue sesiones futuras, pero no uno que sume más encima.
5. Las sesiones `skipped` y `moved` no cuentan como entrenamiento.

### Carga máxima (`getConstraints`)
- Con las **2 semanas inmediatamente anteriores** en el historial: su promedio +10%, pero **nunca
  menos que la carga de la meta del usuario**. El +10% limita subir por sobre la meta, no impide
  alcanzarla.
- Sin ese historial, o con carga 0: la carga de la meta con 50% de holgura.
- Se ignoran la semana actual y las semanas viejas; filas repetidas de una semana se suman. La meta se limita a 30–600.

## Revisión
La primera versión pasó sus 47 tests, pero el subagente `code-reviewer` encontró 5 bloqueantes:
datos mal formados que saltaban el control de carga, fechas sin validar, el pasado que impedía replanificar,
carga calculada distinto en generación y validación, y sin tope diario. Todos tienen tests (66 en total).

## Guardado y check-in (fase 1c-b)
- **Guardar un plan** (`save_week_plan`): solo el servidor, después de `validatePlan()`. Si el plan
  generado no pasa la validación, **no se guarda nada** y sigue vigente el anterior.
- **Carreras:** el servidor envía el plan vigente que leyó; si cambió entre la lectura y el guardado
  (por ejemplo, un check-in en otra pestaña), se rechaza y se reintenta con datos frescos. El check-in usa el mismo candado.
- **Sesiones conservadas** viajan con su id anterior y sus registros se reenlazan por id
  (no por fecha + deporte, que es ambiguo si hay dos sesiones iguales el mismo día).
- **Check-in** (`set_session_status`): solo sesiones del plan vigente de la semana actual, nunca
  de días futuros ni sesiones movidas. Maneja solo el registro "por toque"; los registros de otras
  fuentes (chat, reloj) tendrán su propio camino cuando existan.
- "Hoy" se calcula con la zona horaria del perfil, que el usuario no puede cambiar directo.

## Consecuencias
- En la fase 3 el agente propondrá planes que pasan por este mismo `validatePlan()`.
- La intensidad del plan v1 es siempre moderada. La progresión (`nextWeekTargets`) queda para la fase 3.
