# ADR 0018 — Edición del plan: días pasados, exigentes manuales y meta por semana

**Estado:** Aceptado (9 dic 2026). Precisa ADR 0017 §3 y §5.

## Contexto
ADR 0017 §5 define la edición (mover, cambiar deporte, duración e intensidad, quitar, agregar) y dice que las
advertencias solo las acepta el usuario. Al diseñar v2-5 aparecieron cuatro problemas:

1. **Olvidos.** Si se te olvidó registrar una sesión, o hiciste algo distinto a lo planificado, hoy solo puedes
   marcarla como hecha con el deporte y la duración planificados.
2. **Exigentes manuales.** El motor reparte como máximo 1 exigente cada 3. Si tú agregas otra, no es un error:
   es tu decisión.
3. **Advertencias aceptadas vs. replanificación.** Al replanificar (configuración, calendario o adaptación diaria)
   el plan se valida otra vez. Si tú aceptaste una advertencia, el plan nuevo la tendría y no se guardaría nunca.
   Las advertencias globales (`hard_back_to_back`, `too_many_hard`, `not_enough_rest_days`) no decían qué sesiones
   las causaban, así que no había cómo saber si eran "tuyas".
4. **Quitar y agregar vs. frecuencia.** La frecuencia es la meta: si quitas una sesión, el motor la vuelve a
   poner; si agregas una, el motor quita una de las suyas.

Decisiones del dueño (9 dic 2026): opción 1 para las exigentes, A y B recomendadas, 3 PR.

## Decisión

### 1. Días pasados de la semana se pueden editar
- Puedes editar sesiones de **días pasados de la semana actual** (deporte, duración, intensidad, día, marcarla
  hecha o no hecha) y **agregar** una sesión que hiciste fuera del plan. Las semanas anteriores quedan cerradas
  (de ellas salen Progreso y la racha), igual que el check-in (`set_session_status`).
  **Desde el ADR 0035, la anterior queda abierta una semana más.**
- Lo pasado es un hecho, no una recomendación: **no genera advertencias** (ya era así en `validatePlanV2`).
- Una edición no cruza "hoy": una sesión pasada no se mueve al futuro ni una futura al pasado.
  Ninguna sesión futura queda "hecha", y una pendiente de un día pasado (olvidada) se corrige marcándola hecha u
  omitida: no puede seguir pendiente.
- Una sesión pasada agregada queda **hecha** y **cuenta para la meta**, igual que hoy cuenta un día entrenado fuera
  del plan en la adaptación diaria (ADR 0017 §4). Como cambiaron los hechos, el servidor vuelve a armar las
  sesiones del motor desde hoy.

### 2. "Demasiadas exigentes" solo aplica al motor
- `too_many_hard` cuenta solo las exigentes **que no editaste tú**. Las tuyas nunca la disparan.
- Si con las tuyas la semana supera 1 de cada 3, la validación devuelve un **aviso informativo** (`notices`,
  nivel `info`, regla `extra_hard`, con tus exigentes en `sessionIndexes`): lo dice con honestidad, pero no pide
  confirmación ni bloquea. Si el exceso ya es del motor, lo dice `too_many_hard` y el aviso no se repite.
- El motor descuenta tus exigentes de su cuota (ya era así), así que nunca agrega más.
- **Dos exigentes en días seguidos sigue siendo advertencia**: no es cuántas haces, es dejar 48 horas para
  recuperarte.

### 3. Advertencias por sesión
- Cada advertencia dice qué sesiones la causan: `sessionIndex` (de una sesión) o `sessionIndexes` (globales; solo
  sesiones futuras que la causan o empeoran).
- `unacceptedWarnings(validation, sessions)`: una advertencia se tolera solo si **todas** sus sesiones son
  editadas por ti (`editedByUser`). Si involucra una del motor, o no dice qué sesiones, es nueva y el plan no se
  guarda. Así se compara por sesión, no por nombre de regla (pendiente de la revisión de v2-4).
- La regla central queda: el motor nunca guarda advertencias propias; solo se conservan las que aceptaste tú.
- Al editar, solo se te pide confirmar advertencias en las que participa **la sesión que estás editando**
  (aunque ya fuera tuya: su visto bueno se da ahora). Si una advertencia toca sesiones del motor (por ejemplo, al
  quitar una sesión su exigente pasa a ser "demasiadas", o pusiste una exigente pegada a una del motor), primero
  el motor rearma lo suyo desde hoy: nunca se te pide aceptar algo que el motor puede evitar. Solo si después de
  eso la advertencia sigue tocando tu sesión, se te pide confirmarla. Antes de editar, el servidor pone el plan al día
  (calendario cambiado, adaptación diaria) por la misma razón.
- Toda edición (también agregar y confirmar advertencias) queda atada al plan que viste: si el plan cambió, no se
  guarda y la app vuelve a mostrar el plan nuevo.
- "Reubícala" de verdad cambia el día: al rearmar después de quitar, el motor no usa el día que quitaste.
- Si un cambio de calendario o de ajustes deja con un **bloqueo** una sesión tuya pendiente (por ejemplo, ese día
  ahora estás fuera de casa sin piscina), al replanificar **vuelve al motor y se reemplaza** (`releaseBlockedEdits`),
  y la nota del plan lo dice. Si se conservara, el plan nunca se podría guardar y la semana dejaría de adaptarse.
- Límite conocido: si el cambio deja solo una **advertencia** en una sesión tuya (por ejemplo, una exigente en un
  día que pasó a ser de evaluación), se conserva; Hoy lo mostrará (v2-5c).

### 4. Meta por semana
- **Quitar** (solo sesiones pendientes desde hoy) pregunta: **"Un día menos esta semana"** (la meta de esa semana
  baja en 1) o **"Reubícala"** (la meta no cambia y el motor la pone en otro día).
- **Agregar** en un día de hoy en adelante es **extra**: la meta de esa semana sube en 1, así el motor no quita
  ninguna de las suyas.
- La meta cuenta **días**, no sesiones (como `generatePlanV2`): agregar una segunda sesión en un día que ya cuenta
  no sube la meta, y quitar una de dos sesiones del mismo día no la baja.
- `applyPlanEdit` devuelve `targetDelta` (−1, 0 o +1); `nextTargetAdjust` calcula el ajuste nuevo de la semana,
  ya acotado (meta del perfil + ajuste entre 0 y 7, para que un −1 nunca se pierda contra +1 acumulados sobre 7),
  y `effectiveTargetDays` los combina. La meta del perfil no cambia. Si cambias la meta del perfil a mitad de
  semana, el ajuste se mantiene y la suma se vuelve a acotar.

- **En Hoy y en la racha manda la meta de la semana** (decisión del dueño, 9 dic 2026): si esta semana bajaste a 2,
  Hoy dice "1 de 2" y la semana cuenta para la racha al cumplir 2. Cada semana pasada se mide con su propia meta
  si la tuvo (`weekTargets` en `consistencyStreak`/`consistencyBase`); si no, con la del perfil. Una semana con
  meta 0 es una semana libre: no suma y corta la racha (salvo la semana en curso, que nunca la corta).
  La semana en que empezaste tiene su propia regla (ADR 0029).
  Límite conocido: la meta de una semana pasada se reconstruye con la meta del perfil de hoy más el ajuste que
  tuvo esa semana; si cambiaste tu meta habitual después, esa semana se mide con la meta nueva.

- **"No pude" ofrece otro día** (UX-2, 22 dic 2026). En Inicio, "No pude" pregunta si poner la sesión otro día (es la
  misma edición "Reubícala") o dejarla como no hecha (como antes: el motor revisa la semana al día siguiente). El
  último día de la semana no hay a dónde moverla, así que se marca directo.
- **Reubicar nunca pierde la sesión en silencio**: si después de rearmar quedan menos sesiones pendientes que antes,
  no se guarda nada y se dice por qué: no hay otro día con lugar (`NO_OTHER_DAY`) o la meta queda cubierta sin ella
  (`GOAL_COVERED`; el motor completa días de meta, no agrega extras). Cuando sí se guarda, un aviso nombra los días que quedan pendientes,
  porque el motor puede haber movido también otras sesiones suyas.
- Con la meta de la semana ya fuera de alcance, Inicio no muestra la sugerencia de subir los días (la de minutos sí).

- **Si el motor reacomodó, la nota dice qué cambió** (UX-2, 22 dic 2026): día por día, "viernes, gimnasio (antes,
  natación)" (`planChanges`). Va en la primera oración de la explicación guardada con el plan, así Inicio la sigue
  mostrando si vuelves a abrir la app ese día. No repite la sesión que cambiaste tú. Si
  al rearmar todo quedó igual, no dice "reacomodé". El coach muestra lo mismo antes de aplicar.

### 5. Alternativa a cada advertencia
`alternativeFor(warning, sessions, ctx, index)` propone un cambio a la sesión editada que elimina esa advertencia sin
crear otra en esa sesión: exigente → moderada (`hard_back_to_back`, `no_hard_day`), duración → el tope
(`session_spike`), día no disponible → el día disponible libre más cercano (`date_not_available`). Cada propuesta se
verifica con `validatePlanV2`: aplicada, esa sesión no puede quedar con un bloqueo ni con una advertencia que no
tenía (por ejemplo, un día fuera de casa o pegado a otra exigente). Si no hay una alternativa segura, devuelve
`null` y la app lo dice.

### 6. Sesiones editadas
- `PlannedSession.editedByUser` y `planned_sessions.edited_by_user` (migración 0015, v2-5b).
- Una sesión pasa a ser tuya solo si cambias su día, deporte, duración o intensidad. Marcarla hecha u omitida no
  cambia de quién es (el motor la sigue manejando y sus reglas siguen aplicando).
- Una sesión tuya pierde su `purpose`: ese campo describe la intención del motor, no la tuya.
- Al replanificar se conservan tal cual (además de lo pasado y lo ya resuelto).

## Consecuencias
- `validatePlanV2` devuelve `notices` además de `blocks` y `warnings`; `ok` no depende de los avisos.
- Toda la lógica nueva es pura y va en `packages/core` (`applyPlanEdit`, `unacceptedWarnings`, `alternativeFor`,
  `effectiveTargetDays`), con tests primero.
- La RPC de edición `edit_week_plan` (v2-5b) es la segunda defensa: candado de la semana, solo la semana actual,
  plan esperado **y estado esperado de cada sesión** (un check-in en otra pestaña no se pisa), nada fuera de la
  semana, ninguna sesión futura hecha, y cada advertencia debe venir en `p_accepted_rules` (reemplaza el
  `p_accept_warnings` booleano del ADR 0017 §5: así la base sabe *qué* aceptaste).
- Registros: si corriges una sesión hecha, su registro por toque se corrige **solo en los campos que cambiaste**
  (la duración real que registraste no se pierde si solo corriges el día o el deporte); la distancia se borra si
  deja de ser natación o de ser plausible. Si la desmarcas, su registro se borra. Los registros de otras fuentes
  (importados) no se tocan.

## Plan de trabajo
1. **v2-5a** Este ADR y el core (sin migración).
2. **v2-5b** Migración 0015, RPC de edición, servidor (conservar editadas, meta por semana).
3. **v2-5c** UI: hoja de sesión, agregar, advertencias con alternativa, avisos.
