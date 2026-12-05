# ADR 0014 — Ajustes del usuario por día

**Estado:** Aceptado (detalla el ADR 0006)

## Contexto
El calendario adivina; el usuario sabe. Casos reales: "vacaciones, pero el hotel tiene piscina", "examen,
pero no estoy sobrecargado", "hoy no puedo entrenar". Los ajustes viven en `context_overrides` y mandan
sobre lo que dice el calendario.

## Decisión
1. **Orden**: primero el calendario (`dayContexts`), después los ajustes (`applyOverrides`) y al final las
   restricciones de la semana (`applyCalendar`). Los ajustes se aplican en orden de creación: si dos tocan el
   mismo campo del mismo día, gana el último.
2. **Qué hace cada ajuste** (un campo vacío no cambia nada):
   | Ajuste | Efecto |
   |---|---|
   | `away: true/false` | Fuera de casa, o en casa aunque el calendario diga vacaciones |
   | `facilities: ["pool"]` | Fuera de casa, pero con piscina o cancha disponible |
   | `load: "normal"` | Anula los efectos de una evaluación **ese día**: puede haber intensidad y ese día no baja la carga de la semana |
   | `load: "high"` | Nada intenso ese día. No baja la carga de la semana: es un día pesado, no una semana de examen |
   | `noTraining: true` | El día sale del plan |
3. **Los ajustes son estrictamente por día.** Un examen el jueves también deja el miércoles sin intensidad.
   Si el usuario dice "carga normal" para el jueves, la pantalla le ofrece aplicarlo también al miércoles,
   en vez de que el motor adivine qué días dependían de ese examen.
4. **Fuera de casa con lugar**: `applyCalendar` recibe el catálogo de deportes y calcula
   `awayAllowedSports[día]`, es decir, los deportes cuyos requisitos de lugar (`pool`/`court`; un compañero
   no es un lugar) están todos disponibles. El generador y `validatePlan` usan ese mismo dato.
5. **Generador**: una sesión se acepta solo si todas las sesiones elegidas siguen teniendo un día posible
   (emparejamiento sesiones ↔ días). Después se reparten los días y se alternan los deportes cuando se puede.
6. **Pasado que ya viola una regla**: lo ya hecho no bloquea planificar el resto de la semana. Una regla solo
   rechaza las sesiones futuras que la **empeoran**. Por ejemplo, después de 3 días intensos, un trote moderado
   está permitido y otra sesión intensa no.

## Consecuencias
- Una prueba de propiedad (`plan.test.ts`) comprueba con 3.000 semanas al azar que todo plan generado pasa
  `validatePlan`, y acepta `PROPERTY_RUNS` y `PROPERTY_SEED` para correr más casos.
- Falta una columna para "no puedo entrenar" en `context_overrides` (migración de la fase 2c-2).

## Cómo se guarda un ajuste tocando un día (fase 2c-2)
- Cada ajuste se guarda como filas **de un solo día** en `context_overrides`, con `source = 'tap'` y
  `anchor_date` = el día que se tocó. "Carga normal + víspera" son dos filas con el mismo `anchor_date`.
- `save_day_adjustment(fecha, filas)` (security definer, valida todo) reemplaza en una transacción las filas
  de ese `anchor_date`, con un candado por usuario, y marca `profiles.calendar_changed_at`. Así la próxima carga
  rehace el plan aunque la replanificación de ese momento falle (mismo mecanismo que el calendario, ADR 0013).
- **Prioridad**: se aplica primero lo derivado de otro día (la víspera) y después lo elegido directamente para
  cada día. Por ejemplo, un "Día pesado" puesto en el miércoles manda sobre la víspera de un "Carga normal" del
  jueves, aunque el jueves se guarde después.
- Solo se ajustan días desde hoy hasta el domingo. La víspera se ofrece solo si no es un día pasado.
- Restricciones en la base: lugares solo `pool`/`court`, origen `tap`/`chat`, filas `tap` de un día con
  `anchor_date`, y un índice único `(user_id, anchor_date, date_to)` para `tap`.
- Los ajustes se **combinan por campo** (no se reemplaza el día entero): "En casa" el miércoles más la víspera de
  "Carga normal" del jueves dejan el miércoles en casa y sin restricción de intensidad.
- Carrera conocida (la misma del ADR 0013): si otro proceso está armando un plan justo mientras se guarda un ajuste,
  ese ajuste puede quedar sin aplicar hasta el próximo cambio. Se cerraría guardando en el plan la marca leída.
