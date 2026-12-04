# ADR 0006 — El usuario corrige el contexto conversando (o con un toque)

**Estado:** Aceptado

## Contexto
La clasificación automática del calendario (ADR 0003) no puede conocer todos los matices:
- "Estoy de vacaciones, pero el hotel tiene piscina."
- "Tengo examen el jueves, pero no estoy sobrecargado."
- "Esta semana estoy con poco ánimo, prefiero sesiones cortas."

## Decisión
1. **Overrides de contexto** (`context_overrides`): ajustes del usuario por rango de fechas que
   **tienen prioridad sobre todo lo demás**.

   Orden de prioridad para decidir el contexto de un día:
   `override del usuario > regla del usuario (calendar_rules) > clasificación IA > valor por defecto`

2. **Qué se puede ajustar**:
   | Campo | Ejemplo |
   |---|---|
   | `away` | `false` aunque el calendario diga vacaciones |
   | `available_facilities` | `["pool"]` → hay piscina aunque esté fuera |
   | `load` | `normal` aunque haya examen |
   | `preference` | `"sesiones cortas"`, `"nada intenso"` |
   | `note` | Texto libre que el agente puede leer |

3. **Dos formas de crearlos**:
   - **Conversando**: "Me voy a Pucón del 10 al 17, pero hay piscina en el hotel" →
     el agente llama a `set_day_context` y **confirma lo que entendió** antes de replanificar
     ("Entendido: del 10 al 17 estás fuera, con piscina disponible. ¿Lo dejo así?").
   - **Con un toque**: en la vista semanal, tocar un día muestra chips
     (`En casa / Fuera` · `Piscina ✓` · `Carga normal / alta`) para ajustar en segundos.
4. Al crear o cambiar un override se recalcula la disponibilidad y, si corresponde, se replanifica.
5. Cuando el agente corrige un mismo patrón varias veces, **sugiere** convertirlo en regla
   permanente ("¿Quieres que los eventos 'Examen' no cuenten como carga alta?").

## Consecuencias
- El usuario siempre tiene la última palabra sobre su propio contexto.
- Nueva tool `set_day_context`, nueva tabla `context_overrides`.
