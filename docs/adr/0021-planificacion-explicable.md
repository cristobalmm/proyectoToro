# ADR 0021 — Planificación explicable y criterios para mejorar el estado físico

**Estado:** Aceptado (10 dic 2026).

## Contexto
El dueño pidió (10 dic 2026):
1. Que el plan **no recomiende fútbol solo**, porque es difícil de coordinar: si lo propone, que sea "fútbol o otra
   cosa". Eligió **plan B solo para el fútbol** (el tenis sigue como hoy).
2. Que cada sesión planificada **justifique** su día y su deporte: ¿fue por disponibilidad, para activar ciertos
   músculos, para retomar un deporte?
3. Recordar el objetivo de la app: **trazabilidad y motivación para mejorar el estado físico**.

Hoy el motor v2 (ADR 0017) decide por disponibilidad, rotación con foco, reglas de intensidad y topes de duración.
Guarda un `purpose` (base, exigente, recuperación, larga), pero la app no lo muestra. **No considera músculos ni
cuánto llevas sin un deporte.** Mostrar razones que el motor no usó sería deshonesto.

El dueño eligió: razones reales **y** criterios nuevos (retomar, variedad, equilibrio de músculos, progresión), con
la planificación antes que el gimnasio (pasos 4/5 y 5/5 de ADR 0019).

## Decisión
1. **Razones estructuradas.** `generatePlanV2` devuelve, por sesión, una lista de razones con código y datos
   (`{ code: "resume", sportId: "swimming", days: 16 }`), no texto. La web las traduce a español. Se **guardan con el
   plan** (columna `reasons jsonb` en `planned_sessions`), porque una razón vale para el momento en que el motor
   decidió; no se reconstruye después. Una sesión editada por el usuario es suya y pierde sus razones (como hoy pierde
   `purpose`, ADR 0018 §6).
2. **Fútbol con plan B.** La sesión guarda un deporte alternativo (`alt_sport_id`, `alt_duration_min`). El plan B
   es el deporte del usuario de mayor preferencia que no requiere compañero; sin plan B posible, el motor no propone
   fútbol. Al registrar, el usuario elige cuál hizo; cualquiera cuenta para la meta.
3. **Criterios nuevos** (investigación §7), cada uno con su razón y su base:
   - **Retomar** (F44–F46): un deporte tuyo sin hacer hace ≥14 días recibe un turno de los que no son del foco.
   - **Variedad** (F47, F48): con ≥2 sesiones nuevas y ≥2 deportes, al menos 2 deportes distintos.
   - **Equilibrio de músculos** (F1, F21, §2, §6.2): **1 día** de fortalecimiento por semana si tienes gimnasio o peso
     corporal (decisión del dueño; la OMS recomienda 2 y la razón lo dice con honestidad); y, como criterio práctico,
     no repetir la misma zona del cuerpo en días seguidos cuando hay otra opción.
   - **Progresión** (F21, F24): tras 3 semanas seguidas cumpliendo la meta, la app **sugiere** subir (no lo impone).
4. **Prioridad cuando chocan:** reglas de seguridad (descanso, exigentes, tope por sesión, lugar) > tu meta de días >
   retomar > fortalecimiento 1 día > variedad > zona del cuerpo > foco y rotación.
5. **Lo que la app no dirá:** que alternar deportes previene lesiones (F49), ni que perderás tu condición si haces
   otros deportes (los estudios son de dejar de entrenar del todo).

## Pasos
- **P1** este documento + investigación §7 (sin código).
- **P2** razones visibles para lo que el motor ya hace (core + migración 0018 `reasons` + "¿Por qué esta sesión?").
  Códigos: `spread`, `focus`, `rotation`, `only_sport`, `place` (solo si el deporte previsto no se podía hacer ese
  día), `hard`, `recovery`, `moderate`, `long`, `capped`. Las sesiones de planes anteriores dicen que no hay razones
  guardadas; nunca se reconstruyen.
- **P3** fútbol con plan B (core + migración 0019 + registro). `PLAN_B_SPORTS = ["football"]`; plan B = tu deporte de
  mayor preferencia sin compañero (`partnerSports` del catálogo) que se pueda ese día, con su duración típica bajo el
  tope de 30 días (nunca "larga"). Sin plan B ese día, no hay fútbol ese día; sin ningún plan B, el fútbol sale de la
  rotación (también como foco). Razón `plan_b`. Al editar, el plan B se conserva salvo que cambies el deporte. El
  registro queda con el deporte que hiciste (métricas y energía correctas).
- **P4a** criterios nuevos que eligen el deporte de cada sesión (core, sin migración): foco con k=2 → 1 + 1
  (`variety`); turnos que no son del foco: primero `resume` (≥14 días, el más olvidado primero; dato
  `lastDoneBySport` leído sin límite de fecha), luego `strength` (1 día si hay gimnasio/peso corporal y la semana no
  tiene), luego rotación. Al final, entre los órdenes posibles (lugar y plan B), el que menos repite piernas o tren
  superior en días seguidos (`SPORT_REGION`, contando sesiones ya existentes); solo si mejora estrictamente, y las
  sesiones movidas llevan `zone`. Si el orden por defecto no se puede hacer, se usa el reacomodo de siempre sin zona.
  La zona **nunca** quita exigentes ni la sesión larga del orden por defecto. No se retoma un deporte que ya tiene una
  sesión en la semana, ni el fútbol (si siempre haces el plan B, su fecha no avanza). La fuerza va después de retomar:
  si hay más deportes por retomar que turnos libres, esa semana puede quedar sin fuerza. La última vez de cada deporte
  se lee con una consulta por deporte (exacta, sin límite de fecha).
- **P4b** sugerencia de progresión (+5 min al foco y luego +1 día, tras 3 semanas cumpliendo), aceptada por el usuario.
  Hecho así (`progressionSuggestion` en `packages/core/src/progression.ts`, migración `0020`):
  - Solo cuentan semanas **completas** posteriores al último cambio; una semana se cumple con `weekConsistency` y la meta de esa semana.
  - **Subir**: 3 semanas seguidas cumplidas. Se alterna: tras subir minutos se prefiere +1 día (máx. 5) y si no, +5 min al foco.
    Los minutos nunca pasan `RULES.maxSessionMinutes`, 240 ni el tope por salto del planificador (`spikeCap`: 110 % de tu sesión más larga del último mes).
  - **Volver atrás**: solo si el último cambio fue una subida, pasaron ≥ 2 semanas completas desde él, fallaste las 2 últimas y el valor
    sigue siendo el que dejó la subida (si lo cambiaste a mano, no se sugiere). Volver atrás tiene prioridad sobre subir.
  - Tarjeta propia en Hoy con "Aceptar" y "Ahora no". "Ahora no" se guarda en `localStorage` por semana (decisión del dueño: no en el
    servidor), así que en otro teléfono la tarjeta vuelve a aparecer; si el navegador no deja guardar, se oculta solo mientras la página
    esté abierta.
  - Aceptar llama a `apply_progression` (security definer): valida el paso (±1 día en 1–5; ±5 min en 5–300), bloquea la fila y falla con
    `progression_changed` si el valor actual ya no es el de la sugerencia. Luego se replanifica la semana desde hoy.
  - `last_progression` se lee en una consulta aparte y no crítica: si falta la migración, Hoy funciona igual, sin tarjeta.
  - Los minutos se mueven dentro del rango de `user_sports` (10–240, migración 0007), el mismo que aceptan Ajustes y el RPC.
  - Limitación conocida: las semanas pasadas se miden con tu meta **actual** (como la racha). Si bajas tu meta a mano en Ajustes,
    semanas que antes no cumplías pueden pasar a cumplidas y aparecer al tiro una sugerencia de subir. Se puede resolver anotando
    los cambios manuales en `last_progression`; queda pendiente.
- Luego, gimnasio (ADR 0019, pasos 4/5 y 5/5).

## Decisiones del dueño (10 dic 2026)
- Plan B **solo para el fútbol**; el tenis sigue como hoy.
- Razones reales **y** criterios nuevos; la planificación va antes que el gimnasio.
- **Retomar:** desde **14 días** sin un deporte.
- **Variedad:** con 2 sesiones nuevas, **1 del foco + 1 de otro deporte**.
- **Fortalecimiento:** **1 día** por semana (no 2). La razón dirá: "Fuerza 1 día esta semana; la OMS recomienda 2".
- **Progresión:** tras 3 semanas seguidas cumpliendo, sugerir **+5 min al foco** y, la siguiente vez, **+1 día**
  (máximo 5). Siempre como sugerencia que el usuario acepta.
