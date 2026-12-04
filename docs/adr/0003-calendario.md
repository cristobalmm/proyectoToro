# ADR 0003 — Calendario como fuente principal de disponibilidad

**Estado:** Aceptado (actualizado: fuente principal = Outlook)

## Contexto
El plan tiene que respetar la vida real del usuario. Que un bloque esté ocupado no basta:
"Vacaciones en el sur" significa que **no está en casa** (sin su piscina ni su club de tenis),
no solo que tiene una hora tomada.

## Decisión
1. **Calendario en modo solo lectura**, sincronizado periódicamente (cron + al abrir la app),
   detrás de una interfaz `CalendarProvider` con adaptadores:
   - `outlook` (**fase 2, principal**): Microsoft Graph API (`Calendars.Read`, OAuth).
     El usuario ve su calendario en la app Calendario del iPhone, pero los eventos
     viven en su cuenta de Outlook: se leen en la fuente, no en el iPhone.
   - `ics` (opcional, arranque rápido): URL de calendario publicado (.ics) desde Outlook.
     Sin OAuth, pero la URL da acceso a quien la tenga: se guarda cifrada y es de solo lectura.
   - `google` / `icloud` (si en el futuro hace falta). iCloud no tiene API oficial de
     calendario (solo CalDAV con contraseña de app), y EventKit exige app nativa.
   Se leen **todos los calendarios que el usuario marque** en la configuración, no solo el principal.
2. **El LLM clasifica cada evento en una categoría** (salida estructurada); el motor de reglas
   usa la categoría. El LLM *no* decide el plan a partir del calendario directamente.

| Categoría | Ejemplo | Efecto en el plan |
|---|---|---|
| `busy` | "Clase IIC2154", "Reunión capstone" | Bloquea ese horario |
| `away` | "Vacaciones", "Viaje a Pucón", "Matrimonio en Viña" | Días fuera de casa: solo deportes sin requisitos de lugar, o descanso |
| `high_load` | "Examen", "Entrega final" | Reduce intensidad/volumen ese día y el anterior |
| `active` | "Partido de fútbol", "Trekking" | Cuenta como actividad (se sugiere registrarla) |
| `ignore` | "Cumpleaños de X" (todo el día, sin bloqueo real) | Sin efecto |

3. **Clasificación con caché**: se clasifica un evento solo si es nuevo o cambió
   (`event_id` + `updated`). Se usa un modelo pequeño y barato para esta tarea.
4. **El usuario puede corregir** una clasificación ("eso no es un viaje"). La corrección se
   guarda como regla (`calendar_rules`: patrón de título → categoría) que se aplica antes del LLM.
5. **Deportes con requisitos**: cada deporte declara qué necesita (`pool`, `court`, `partner`).
   En días `away`, el motor solo permite deportes sin requisitos (trote, peso corporal) o descanso.

6. La clasificación automática **nunca tiene la última palabra**: el usuario puede corregir
   cualquier día conversando o con un toque (ADR 0006).

## Privacidad
- Solo se guardan inicio, fin, categoría y un hash del título. No se guardan descripciones ni invitados.
- El token de Google se guarda cifrado; el permiso pedido es de **solo lectura**.

## Consecuencias
- La disponibilidad pasa a ser: `franjas base − eventos busy − días away`, calculada en `core`.
- El MVP puede partir con disponibilidad manual y sumar el calendario en la fase 2.
