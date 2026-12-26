# ADR 0047: Registrar un plan propio

Fecha: 26 dic 2026 · Estado: propuesta (se acepta con el merge)

## Contexto
La app siempre elegía los días y los deportes. Quien ya entrena, por ejemplo, lunes, miércoles y viernes en la mañana no
podía decirlo: marcar solo esas franjas dejaba los días bien, pero el motor repartía los deportes a su manera y, si
fallaba uno, no quedaba ningún horario donde recuperarlo.

## Decisión
1. **"¿Ya tienes un plan?"** en Arma tu semana: *Que la app arme mi semana* (como hasta ahora) o *Ya tengo mi plan*. En el
   segundo, por cada día se elige deporte y franja, o descanso (`routine_sessions`, migración 0027).
2. **Los horarios pasan a ser dónde recuperar.** Las franjas del plan ya cuentan como horario; las demás que marques son
   las que se usan si fallas un día. Si no hay ninguna, la app lo advierte.
3. **`generateWeek` (core) envuelve al motor**: primero cada sesión en su día; después, las que ya no se pueden hacer ese
   día van a otro horario libre con el **mismo deporte**, lo más separado posible; y si tu meta pide más días, el resto lo
   pone `generatePlanV2`. Todo pasa por `validatePlanV2`, como siempre.
4. **Lo que decides en la semana manda.** Si mueves o quitas una sesión fija, rehacer la semana no la devuelve a su día
   (`plannedDates`: los días pendientes del plan vigente), salvo que no quede ningún otro horario. Al cambiar Ajustes
   manda el plan fijo nuevo.
5. **Los minutos son los del deporte**, no de cada día: una sola parte donde cambiarlos.

## Lo que el motor sigue haciendo
- La intensidad: máximo 1 exigente cada 3 y nunca seguidas (o todo suave si recién empiezas).
- Acortar si no cabe en el hueco, si hay un examen o si es un salto grande frente a lo último que hiciste.
- Sugerir subir la meta o los minutos, solo si lo aceptas. No hay sesión "larga": tus minutos no cambian solos.

## Alternativas descartadas
- **Marcar cada sesión como editada por ti cada semana**: ya existía, pero el motor no podría moverla si la fallas.
- **Hora exacta (07:30)**: el resto de la app trabaja con franjas. Se puede sumar después.
- **Dos sesiones el mismo día y minutos distintos por día**: alargan el formulario. Quedan fuera por ahora.

## Consecuencias
- Máximo 6 días: el motor siempre deja uno de descanso (ADR 0017).
- La meta de tu primera semana (ADR 0029) cuenta al menos los días que quedaban de tu plan.
- Si la semana ya partió al registrar el plan, los días que pasaron sin registro cuentan como no hechos.
- Sin la migración 0027 la app funciona igual y la pregunta no aparece. Si el plan fijo no se puede leer, no se planifica:
  es mejor dejar el plan anterior que reemplazarlo por uno de la app.
