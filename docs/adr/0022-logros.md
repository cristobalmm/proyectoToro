# ADR 0022: Logros calculados desde el historial

- **Estado:** aceptado (14 dic 2026)
- **Reemplaza en parte:** ADR 0004 §Logros (la tabla `achievements` no se usa)

## Contexto
Fase 3a: logros para motivar, con el objetivo de la app de mejorar el estado físico. El ADR 0004 proponía logros
determinísticos guardados en la tabla `achievements`.

Decisiones del dueño (14 dic 2026):
- **Tipos:** constancia, acumulados y récords personales. Quedan fuera variedad y regreso.
- **Dónde se ven:** en una sección "Logros" en Progreso, con el siguiente por conseguir y cuánto falta, y destacados en la
  tarjeta tras la sesión (PR siguiente).

## Decisión
Los logros **se calculan siempre desde el historial** con `achievements()` en `packages/core/src/achievements.ts`. No
se guardan.
- **Honestidad:** si corriges o borras un registro, el logro cambia con él. Nunca queda un logro que los datos ya no
  sostienen.
- **Simplicidad:** sin migración, sin cron y sin estado que sincronizar. La tabla `achievements` (0002) queda sin uso y
  se puede borrar en la limpieza.

**Hitos** (cada uno se gana una vez, en la fecha del registro que lo cruza):

| Familia | Umbrales |
|---|---|
| Racha de semanas cumpliendo la meta | 2, 4, 8, 12, 26, 52 |
| Horas totales | 10, 25, 50, 100, 250, 500, 1000 |
| Km nadados | 5, 10, 25, 50, 100, 250 |
| Km trotados | 10, 50, 100, 250, 500, 1000 |
| Desnivel subido en trekking (m) | 1.000, 5.000, 10.000, 25.000, 50.000 |

- Solo se suman distancias y desniveles creíbles (las mismas reglas de `metrics.ts`).
- El "siguiente" muestra lo que llevas redondeado hacia abajo y lo que falta redondeado hacia arriba.
- Un hito de racha ganado no se vuelve a ofrecer. Si tu mejor racha fue 8 semanas, el siguiente es 12.

**Récords personales:**
- **Mejor ritmo nadando:** solo en sesiones de 1 km o más, para que sean comparables.
- **Mejor ritmo trotando:** solo en salidas de 3 km o más.
- **Mejor tiempo en un cerro:**
  - Solo si mejoraste frente a una salida anterior comparable (±10 % de distancia y desnivel, ADR 0020).
  - Si a alguna de las salidas le falta la distancia o el desnivel, el récord se muestra igual, pero con la aclaración
    de que no pudimos confirmar que fuera la misma ruta (`assumed`).
  - Si el mejor tiempo es la primera vez, no se presenta como récord.
- **Ritmos:** si la mejor fue tu primera sesión comparable, no hay "antes". La app dice si es tu única sesión o si
  ninguna de las siguientes la superó (`count`).
- **Mejor peso por ejercicio del gimnasio**, con `bestWeights`.

**Historial cortado:** Progreso lee hasta 5.000 registros. Si no cupo entero:
- No se muestran acumulados ni récords, porque no se pueden afirmar, y la sección lo dice.
- De la constancia se muestran la racha actual y el siguiente hito, pero no los hitos ganados, porque sus fechas no
  serían confiables. Límite: como no se sabe qué hitos ganaste, el siguiente puede ser uno que ya conseguiste antes.
- En el gimnasio, si la lista de ejercicios falla o viene cortada, no hay récords de peso y la sección lo avisa.

**Metas por semana:** la racha usa las metas propias de cada semana (`weekly_plans.target_days_adjust`), igual que en
Hoy.

## Consecuencias
- **Racha:** para las semanas sin meta propia usa la meta actual; la meta base histórica no se guarda. Si bajas la meta,
  una racha vieja puede aparecer cumplida.
- **Por qué los umbrales están en core:** cambiarlos cambia los logros de todos hacia atrás. Es aceptable porque no se
  guardan.
- **Tarjeta (3a-2):**
  - `achievementsOfLog(a, logId)` da los hitos que cruzó ese registro y los récords vigentes en que mejoró. Un ritmo sin
    marca anterior no se celebra como récord. Los pesos del gimnasio ya salen en "Tus pesos".
  - Hoy lee todo el historial (hasta 5.000 registros) en una consulta no crítica. Si falla o se corta, no se destaca
    nada.
  - El destacado se calcula con el historial de hoy: si una sesión posterior superó un récord, la anterior ya no lo
    muestra, porque deja de ser vigente. Los hitos sí quedan, porque se cruzaron en ese registro.
