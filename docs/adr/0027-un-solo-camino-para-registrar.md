# ADR 0027: Un solo camino para registrar

- **Estado:** aceptado (22 dic 2026), UX-1c. Precisa ADR 0016 y ADR 0018 §1.

## Contexto
"Lo hice" en la tarjeta de hoy abre el formulario de registro (tiempo, distancia, intensidad, ejercicios). Marcar
"La hice" al editar una sesión, o registrar una de un día pasado, no lo abría: quedaba hecha con los minutos
planificados y sin metros. Feedback del dueño, 18 dic 2026.

## Decisión
1. **"La hice" siempre pasa por el mismo formulario** (`LogSheet`). La hoja de edición pregunta solo el día, el deporte
   y si la hiciste; con "La hice" el botón dice "Seguir".
2. **No se guarda nada hasta el final.** Si cancelas el formulario, todo queda como estaba.
3. **Lo que anotas es del registro, no del plan.** Hacer 60 min de una sesión de 45 ya no cambia lo planificado.
4. **El plan se edita solo si hace falta** (`buildLogStep`): otro día, otro deporte, una sesión que no estaba, o una de
   un día pasado que pasa a hecha (cambian los hechos y el motor rearma lo que queda). Va por `planEdit`, con las mismas
   validaciones de siempre.

## Cómo se guarda
`logEditedSession` valida primero el formulario, después guarda el plan (`edit_week_plan`) y al final el registro
(`complete_session`). Son dos escrituras: si falla la segunda, la sesión ya quedó hecha y la app lo dice.

Alternativa descartada por ahora: una función SQL que haga ambas en una transacción. Exige una migración y repetir las
reglas del registro; el caso intermedio es raro, no pierde datos y se corrige abriendo la sesión.
