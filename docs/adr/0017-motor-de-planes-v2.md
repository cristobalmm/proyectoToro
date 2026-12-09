# ADR 0017 — Motor de planes v2: horarios, frecuencia, progresión y plan editable

**Estado:** Aceptado (8 dic 2026; incluye el +25% de la sesión larga). Reemplaza partes de ADR 0011.

## Contexto
En v1 (ADR 0011), el motor rellena los días disponibles hasta juntar una meta de **minutos** (150).
Problemas que vio el dueño:
- "Días disponibles" termina significando "días en que entreno": la disponibilidad y el compromiso se mezclan.
- La meta de **días por semana** (fase 3a-5) mide la constancia, pero el plan la ignora.
- El plan no tiene un propósito físico (progresión, alternar suave y exigente) y no se puede editar.
- La carga máxima usa "+10% semanal", una regla que la evidencia no respalda
  (`docs/research/conocimiento-deportes.md`, sección 5).

Decisiones del dueño (7 dic 2026): motor v2 antes de cerrar la fase 3a; objetivo **general + deporte foco**;
editar todo (mover, cambiar deporte, duración e intensidad, agregar y quitar); **quitar** la meta de minutos.

## Decisión

### 1. Entradas separadas
- **Horarios disponibles** (`availability`, sin cambios en la tabla): cuándo *podrías* entrenar. Son opciones.
- **Frecuencia** (`profiles.target_days_per_week`, ya existe): cuántos días a la semana quieres entrenar.
- **Deporte foco** (`profiles.focus_sport_id`, nuevo, opcional): el deporte donde quieres progresar más.
- La meta de minutos (`weekly_minutes_goal`) deja de usarse en el plan. La columna se conserva un tiempo
  y se borra en una migración posterior.

### 2. Generación (`generatePlanV2`, en `packages/core`)
1. Elige **N días** (N = frecuencia menos los días ya entrenados) entre los horarios disponibles que quedan,
   maximizando la separación. Si no alcanzan, planifica menos y lo dice.
2. Reparte deportes: el **foco** recibe la mayoría de las sesiones (si existe); los demás rotan.
3. Asigna intensidades: mayoría suave o moderada, **como máximo 1 exigente cada 3 sesiones**, y nunca dos
   exigentes en días seguidos. La exigente va al deporte foco.
4. Duración por sesión según tu historial de ese deporte: parte de tu duración típica y **nunca supera en más
   de 10% tu sesión más larga de ese deporte en los últimos 30 días**. Sin historial, usa la duración típica.
   **Progresión:** una sesión "larga" del deporte foco por semana, hasta 25% más que tu duración típica (y dentro
   del tope anterior). Nunca el día después de una exigente.
5. Respeta lo que ya existe: calendario (ADR 0012–0014), ajustes por día y **sesiones editadas por ti**.

### 3. Validación con dos niveles (cambio a la regla "solo se guarda si pasa `validatePlan()`")
`validatePlan()` sigue siendo la única puerta, pero cada violación tiene un nivel:
- **Bloqueo** (nunca se guarda): datos mal formados, más de 300 min en una sesión, tope diario,
  sesiones en el pasado, días fuera de casa sin instalación.
- **Advertencia** (se guarda solo si **tú** lo confirmas al editar): dos exigentes seguidas, sesión
  >10% más larga que tu máximo reciente, menos descanso del recomendado, sesión fuera de tus horarios.

El motor **nunca** genera un plan con advertencias; solo tú puedes aceptarlas, sesión por sesión, y la app
te dice por qué es arriesgado y te ofrece una alternativa. Así el plan siempre tiene sentido, sin quitarte el control.

### 4. Se adapta día a día
- Al abrir Hoy, como máximo una vez al día (`adaptCheck`, core), el motor recalcula **lo que queda** de la
  semana si desde la última versión del plan: faltaste a una sesión (quedó pendiente o la marcaste como no hecha
  y ese día no entrenaste), o entrenaste un día fuera del plan. Si faltaste, intenta reubicar para llegar a tu
  frecuencia sin romper las reglas de recuperación. Hoy muestra por qué cambió ("Reacomodé… porque…").
- Si un día quedó una sesión pendiente pero sí registraste entrenamiento, **no** se dice "faltaste": entrenaste.
- Si al reacomodar el plan queda igual, la nota dice "Revisé tu semana…; el resto del plan se mantiene".
- Límite conocido: si la adaptación falla (sería un bug del motor), se registra y se reintenta en la próxima carga.
- Lo pasado no se toca. Tus ediciones se conservan (`planned_sessions.edited_by_user`).
- Si ya no se puede llegar a la meta, lo dice con honestidad (igual que hoy).

### 5. Edición
- Hoja de sesión con: mover de día, cambiar deporte, duración e intensidad, quitar; y "agregar sesión" en un día.
- Cada cambio pasa por una RPC atómica que valida con `validatePlan()` y guarda una nueva versión del plan
  (ADR 0010, 0011). Las advertencias requieren confirmación explícita (`p_accept_warnings`).

## Consecuencias
- Se reemplaza el tope "+10% carga semanal" por el tope por sesión (F24). La carga semanal queda solo
  como métrica (ADR 0016), no como límite.
- **Semana de examen (reemplaza esa fila de ADR 0012):** v1 bajaba la carga máxima de la semana (×0,7). Como v2 ya no
  tiene carga máxima, una evaluación afecta solo a sus días: ese día y el anterior quedan sin sesión exigente
  (y si la marcas como día cargado o sin entrenar, el plan lo respeta). La frecuencia no baja sola: si quieres
  entrenar menos esa semana, lo ajustas tú (v2-5).
- `getConstraints`/`applyCalendar` de v1 siguen como fuente de "qué días se puede"; su carga máxima no se usa.
- Migración nueva: `profiles.focus_sport_id`, `planned_sessions.edited_by_user`, RPC de edición.
- El formulario "Arma tu semana" cambia: "¿Cuándo podrías entrenar?", "¿Cuántos días a la semana?",
  "¿En qué deporte quieres progresar más?". La meta de días sale de "Tu cuerpo y tu meta".

## Plan de trabajo (pasos chicos, cada uno con su PR)
1. **v2-1** Este ADR y la sección 5 de conocimiento (revisión del dueño).
2. **v2-2** Core: `generatePlanV2` y validación con niveles, tests primero.
3. **v2-3** Migración + "Arma tu semana" nuevo (horarios, frecuencia, deporte foco).
4. **v2-4** Adaptación diaria (reubicar lo que queda).
5. **v2-5** Edición de sesiones con advertencias.
6. Después: fase 3a-6 (tarjeta post-sesión).
