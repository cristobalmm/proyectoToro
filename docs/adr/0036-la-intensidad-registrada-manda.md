# ADR 0036: La intensidad registrada manda

- **Estado:** aceptado (25 dic 2026). Precisa ADR 0017 §2 y §3, ADR 0021 (progresión) y ADR 0035 §5.

## Contexto
El motor repartía las exigentes según lo planificado. Si una sesión moderada resultaba exigente y así se anotaba, la
exigente de mañana seguía igual: dos seguidas, que es justo lo que la regla de 48 horas quiere evitar. Y tras 3 semanas
cumpliendo sugería subir la meta aunque todo se hubiera anotado como exigente.

## Decisión
1. **Una sesión hecha vale por la intensidad que se registró.** La planificada solo cuenta si no se dijo otra. Al revés
   también: una exigente que resultó suave deja de ocupar el cupo.
2. **Un registro exigente baja lo que viene, al tiro** (`easeAfterHard`): el día siguiente queda suave y, si ya van más
   exigentes que 1 de cada 3, la próxima baja a moderada.
3. **No se rehace la semana.** Mismos días, deportes y duraciones: solo cambia la intensidad. Mover sesiones por haber
   registrado una sería una sorpresa. Lo que la persona editó no se toca. La nota de Inicio dice qué bajó y por qué.
4. **No se sugiere subir** (minutos ni días) si más de 1 de cada 3 sesiones de las últimas 3 semanas fue exigente.

## Cómo se guarda
Primero se pone el plan al día (`ensureWeekPlan`) y después se guarda la versión con la intensidad bajada, que pasa por
`validatePlanV2` como cualquier otra. Si el plan tenía además otra advertencia, lo rearma el motor. Cada sesión hecha se
compara con su propio registro; el mapa por día y deporte cubre lo que se registró fuera del plan.

## Límites
- Natación con metros no pide intensidad, así que cuenta como lo planificado.
- Un registro exigente fuera del plan marca el día, pero no ocupa cupo: el cupo cuenta sesiones del plan.
- Si se deshace el registro, la intensidad ya bajada no vuelve sola. Se cambia en Editar.
- La regla de 1 de cada 3 y las 48 horas vienen del ADR 0017 (docs/research/conocimiento-deportes.md §5).
