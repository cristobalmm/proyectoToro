# ADR 0012 — Clasificación del calendario sin LLM

**Estado:** Aceptado (reemplaza el punto 2 y 3 del ADR 0003)

## Contexto
El ADR 0003 proponía que un LLM clasificara cada evento. Al revisar los calendarios reales del
usuario, ya están separados por significado: `Examen`, `Interrogaciones`, `PUC` (tareas/controles),
`Pega` (trabajo remunerado, bloques fijos) y `Casa` (eventos, cumpleaños, vacaciones, matrimonios).
Cada calendario de iCloud tiene su propio enlace .ics.

## Decisión
1. **El tipo lo elige el usuario por calendario** (`CalendarKind`): `exam`, `quiz`, `busy`, `mixed`.
   Ejemplo: Examen → `exam`, Interrogaciones → `quiz`, PUC y Pega → `busy`, Casa → `mixed`.
2. **Orden de clasificación** de un evento (`classifyEvent`, en `core`):
   1. Reglas del usuario (`calendar_rules`, patrón de título → categoría); gana el patrón más largo.
   2. Calendario `exam` / `quiz` → todos sus eventos son `exam` / `quiz`.
   3. Palabras clave (sin tildes ni mayúsculas): vacaciones, viaje, playa → `away`;
      examen → `exam`; interrogación → `quiz`.
   4. Si no: evento con horario → `busy`; evento de día completo → `ignore`.
3. **Efectos** (`dayContexts`, en `core`):
   | Categoría | Efecto |
   |---|---|
   | `exam` | Sin intensidad alta ese día ni el anterior; la semana baja su carga máxima (`RULES.examWeekLoadFactor`) |
   | `quiz` | Sin intensidad alta ese día ni el anterior; carga semanal igual |
   | `busy` | Bloque horario ocupado ese día |
   | `away` | Día fuera de casa: solo deportes sin requisitos de lugar, o descanso |
   | `ignore` | Sin efecto |
4. Requiere agregar `exam` y `quiz` al enum `event_category` (migración nueva).

## Consecuencias
- Costo cero y resultados reproducibles y testeables.
- Si un evento queda mal clasificado, el usuario lo corrige con una regla (o en la fase 2c, tocando el día).
- Un LLM podría volver más adelante solo para eventos de `mixed` sin palabra clave, si hace falta.
