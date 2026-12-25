# ADR 0040: El plan considera qué músculos trabajaste

- **Estado:** propuesto (25 dic 2026). Reemplaza la "zona" de ADR 0021 (piernas o tren superior) y usa el mapa de ADR 0039.

## Contexto
El dueño pidió que el plan considere de verdad los músculos y el estado físico. Hasta ahora el motor solo distinguía
piernas y tren superior, no miraba lo que registraste, y si no cabían todos tus deportes repetía siempre los preferidos.

## Decisión
1. **Qué deporte entra.** El foco, retomar un deporte (14 días) y el día de fuerza siguen primero. Si para los turnos que
   quedan no caben todos tus deportes, cada turno es para el que tiene **mayor parte de sus músculos principales sin
   trabajar** en los 7 días anteriores ni en el resto de la semana. En empate, tu preferencia. Si caben todos, no cambia.
2. **En qué orden.** Entre los órdenes posibles, el que menos grupos principales repite en días seguidos. Cuenta lo que
   **registraste** (también ayer y el domingo anterior, y los ejercicios del gimnasio), no solo lo planificado.
3. **Lo que no toca.** Los días, cuántas sesiones, la regla de duración, las exigentes (48 horas entre ellas, ADR 0036) y
   la sesión larga: reordenar nunca quita una exigente ni la larga.
4. **Se explica.** La razón `muscles` dice qué músculos decidieron el deporte, solo si cambió lo que habría elegido tu
   preferencia. `zone` se mantiene para las sesiones que cambiaron de día.

## Límites
- Los 7 días y contar grupos son **criterios de producto**, no umbrales con estudios. Contar grupos no mide fatiga.
- El gimnasio y el peso corporal planificados no tienen músculos conocidos (dependen de los ejercicios): no compiten por
  músculos ni cuentan como repetición. "Qué hacer" (ADR 0039) ya evita ahí lo que cargaste ayer.
- Si no se pueden leer tus ejercicios, el motor rota por preferencia en vez de suponer que no trabajaste algo.

## Consecuencias
- Sin migración: la razón nueva va en el mismo jsonb.
- Quien tiene más deportes que días verá más variedad entre semanas.
