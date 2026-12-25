# ADR 0035: Registrar la semana anterior y no asumir que faltaste

- **Estado:** aceptado (25 dic 2026). Cambia ADR 0018 §1 y precisa ADR 0017 §4.

## Contexto
La semana se cerraba el domingo a medianoche. El lunes ya no se podía registrar lo del domingo, ni en Inicio ni con el
Coach: esa sesión se perdía para siempre de la meta, la racha y los logros. Además, una sesión sin marcar se contaba como
no hecha y la app decía "faltaste a una sesión", aunque lo único que se sabía era que nadie la había marcado.

## Decisión
1. **La semana anterior queda abierta una semana más.** Se puede registrar, corregir y agregar lo que faltó. Más atrás
   sigue cerrado: con más distancia la memoria falla y el historial dejaría de ser confiable.
2. **Sin marcar no es faltar.** El día se ve distinto ("sin marcar") y la nota del plan dice "quedó una sesión sin
   marcar". "Faltaste" solo aparece si la persona dijo que no la hizo.
3. **La app pregunta.** Inicio muestra "¿La hiciste?" con la sesión sin marcar más reciente, de a una. El aviso de la
   mañana lo pregunta por lo de ayer, pero solo si ya se iba a enviar: no hay avisos nuevos.
4. **Mientras no se sabe, el plan se reacomoda igual.** Esperar una respuesta dejaría la semana detenida.
5. **Un registro de la semana anterior cambia el plan actual solo si rompe una regla.** El caso típico: el domingo fue
   exigente y el lunes tenía otra exigente. El motor lo reacomoda y la nota dice por qué.

## Cómo se guarda
La semana sale del plan que se estaba viendo (`expectedPlanId`), no de la fecha de hoy. `loadWeek` la lee con las mismas
reglas; como todos sus días ya pasaron, el motor no agrega sesiones. La migración 0024 solo cambia el límite de
`set_session_status`, `complete_session` y `edit_week_plan`.

## Límites
- Sin plan guardado esa semana no hay dónde registrar.
- La sugerencia de subir o bajar la meta pudo calcularse antes de completar la semana: se recalcula al volver a abrir Inicio.
