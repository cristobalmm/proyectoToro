# ADR 0038: Los exámenes bajan la carga y cada sesión cabe en su hueco

- **Estado:** aceptado (25 dic 2026). Precisa ADR 0012 y ADR 0017 §2 y §3.

## Contexto
- Ajustes prometía que con un examen "la semana baja su carga". El motor v2 dejó de usar la carga máxima semanal, así
  que solo evitaba las exigentes el día del examen y el anterior.
- Un día con 45 min libres aceptaba una sesión de 90. Y el plan no decía a qué hora cabía cada sesión.

## Decisión
1. **Carga baja del lunes al último examen de la semana** (`lightDates`). Nada exigente ni largo, y sesiones de 70% de lo
   habitual, con mínimo 20 min. Los partidos no se acortan: van suaves. Los días de la meta no cambian y después del
   examen vuelve lo normal. "Carga normal" en ese día lo anula, como antes. Una interrogación no cuenta.
2. **La sesión cabe en el hueco libre más largo del día** (`freeMinutes`): tus horarios menos tu calendario. Si no cabe
   se acorta, y un partido que no cabe entero cede el día a otro deporte. El plan B también se ajusta.
3. **Si lo eliges tú, se avisa** (`no_room`): es una advertencia que se puede aceptar, no un bloqueo.
4. **La app dice a qué hora cabe**: "Te cabe entre las 18:00 y las 22:00". Es el primer hueco donde cabe entera. Se
   calcula al mostrar, no se guarda, para que siga al calendario.

## Por qué 70%
Es el mismo factor que ya tenía el motor v1 (`examWeekLoadFactor`). Es un criterio práctico: mantener el hábito con menos
desgaste. No hay un estudio detrás del número.

## Límites
- El hueco no descuenta traslado ni ducha.
- El plan guardado no cambia solo por esta versión: se aplica al próximo rearmado (semana nueva, cambio de calendario o
  de ajustes).
