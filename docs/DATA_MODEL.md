# Modelo de datos

```mermaid
erDiagram
    profiles ||--o{ user_sports : practica
    sports ||--o{ user_sports : ""
    profiles ||--o{ availability : tiene
    profiles ||--o{ weekly_plans : recibe
    weekly_plans ||--o{ planned_sessions : contiene
    planned_sessions ||--o| session_logs : "se cumple con"
    profiles ||--o{ session_logs : registra
    weekly_plans ||--o{ plan_changes : audita
    profiles ||--o{ agent_runs : genera
    profiles ||--o{ push_subscriptions : ""
```

| Tabla | Qué guarda | Notas |
|---|---|---|
| `profiles` | Nombre, zona horaria, meta semanal (30–600 min), `setup_completed_at`, `data_sources` | 1:1 con `auth.users`; ADR 0005 |
| `sports` | Catálogo: natación, tenis, … con unidad de métrica y `requirements` (pool, court, partner) | Global, seed |
| `user_sports` | Qué deportes practica el usuario, preferencia, duración típica | |
| `availability` | Franjas disponibles por día de la semana | Fase 2: reemplazable por Google Calendar |
| `weekly_plans` | Plan de una semana: objetivo de minutos y carga, `version`, `rationale` | Una fila por versión |
| `planned_sessions` | Sesión planificada: fecha, deporte, duración/distancia, intensidad, `status` | `pending · done · skipped · moved` |
| `session_logs` | Lo que realmente hiciste: duración, distancia, RPE, notas, `source`; opcional de reloj: pulso, calorías, SWOLF | Puede existir sin sesión planificada |
| `plan_changes` | Antes/después (jsonb), motivo, explicación del agente | Auditoría |
| `agent_runs` | Tokens, tools usadas, latencia, errores de validación | Observabilidad y costo |
| `calendar_connections` | Proveedor, token cifrado (solo lectura), última sincronización | ADR 0003 |
| `calendar_events` | `event_id`, inicio, fin, hash del título, categoría, confianza, `overridden` | Sin descripciones ni invitados |
| `calendar_rules` | Patrón de título → categoría (correcciones del usuario) | Se aplica antes del LLM |
| `context_overrides` | Ajustes del usuario por rango de fechas (away, instalaciones, carga, `no_training`, preferencia, nota). Los de origen `tap` son de un día y tienen `anchor_date` (el día tocado) | Máxima prioridad (ADR 0006, 0014) |
| `achievements` | Logro, fecha, sesión que lo gatilló | **Sin uso** desde el ADR 0022: los logros se calculan desde el historial. Se puede borrar en la limpieza |
| `session_feedback` | Tarjeta post-sesión (jsonb) | Para no regenerar ni gastar tokens |
| `push_subscriptions` | Endpoint y llaves de Web Push | |
| `rate_limit_hits` | Intentos recientes: límite, HMAC de la persona y hora | Solo servidor; se borra pasado un día (ADR 0042) |

El SQL está en `supabase/migrations/` (`0001` a `0010`), en orden.

## Funciones
- `save_setup(goal, sports, slots)` (migración `0007`): guarda la configuración inicial en una sola transacción, con los permisos del usuario (RLS aplica).
- `save_week_plan(...)` (migración `0009`): guarda una versión del plan en una transacción. Solo el servidor (`service_role`), después de `validatePlan()`.
- `set_session_status(session, status)` (migración `0009`): check-in del usuario sobre su plan vigente (hecha, no hecha, deshacer).
- Migración `0010`: categorías `exam` y `quiz` en `event_category`, y `calendar_connections.kind` (`exam`, `quiz`, `busy`, `mixed`; ADR 0012). El usuario puede leer y cambiar `kind`, nunca `encrypted_secret`.
- Migración `0013` (ADR 0016): `session_logs.intensity` y restricciones de distancia y duración; `profiles.target_days_per_week`, `height_cm`, `weigh_reminder`; tabla `body_weights` (historial de peso, solo de su dueño: RLS + GRANT mínimos); `complete_session(sesión, duración, distancia?, intensidad?)`.
- Migración `0014` (ADR 0017): `profiles.focus_sport_id` (deporte foco, opcional), `planned_sessions.purpose` (base, larga, exigente, recuperación), `save_week_plan` guarda `purpose`, y `save_setup_v2(días, foco, deportes, horarios)`. `weekly_minutes_goal` y `save_setup` (v1) quedan sin uso; se borrarán más adelante.
- Migración `0016` (ADR 0019): deportes `football` (requiere `field` y `partner`), `hiking` y `gym` (requiere `gym`); instalaciones de "Fuera de casa" `field` y `gym`; `session_logs.elevation_gain_m` (solo trekking, 0–9.000 m, nunca mayor que la distancia); `log_distance_ok(deporte, distancia, minutos)` es el único lugar con los límites de distancia por deporte (natación ≤ 130 m/min y 50 km; trote ≤ 25 km/h y 100 km; trekking ≤ 15 km/h y 100 km) y lo usan el check de la tabla, `complete_session` (ahora con `p_elevation`, opcional) y `edit_week_plan`.
- Migración `0017` (ADR 0020): `session_logs.route_name` (nombre del cerro o ruta; solo trekking, 1–60 caracteres sin espacios sobrantes) con índice parcial por usuario y fecha; `complete_session` acepta `p_route_name` (opcional, se limpia; vacío = sin nombre); `edit_week_plan` borra el nombre si el registro deja de ser trekking.
- Migración `0018` (ADR 0021): `planned_sessions.reasons` (jsonb: lista de razones del motor, máx. 12 y 2 KB; null = sin razones guardadas, sesión editada o plan anterior); `save_week_plan` y `edit_week_plan` la guardan (mismo cuerpo que 0015/0017).
- Migración `0019` (ADR 0021): `planned_sessions.alt_sport_id` + `alt_duration_min` (plan B de una sesión, hoy solo fútbol; ambos o ninguno, distinto del deporte de la sesión); `save_week_plan`/`edit_week_plan` lo guardan; `complete_session(p_sport)` registra el deporte de la sesión o su plan B (ningún otro) y valida distancia/desnivel contra el deporte hecho.
- Migración `0020` (ADR 0021, P4b): `profiles.last_progression jsonb` (último cambio aceptado: `direction` up/down, `change` minutes/days, `sportId` solo en minutos, `from`, `to`, `at` YYYY-MM-DD); `apply_progression(p_direction, p_change, p_sport, p_from, p_to)` aplica el cambio a `profiles.target_days_per_week` o `user_sports.typical_duration_min` y lo anota (minutos en 10–240; falla con `progression_changed` si el valor actual no es `p_from`).
- Migración `0021` (ADR 0019, paso 4): tabla `log_exercises` (`log_id`, `position` 0–29, `exercise` 1–60 caracteres limpiado como `cleanGymName`, `sets` 1–20, `reps` 1–100, `kg` nulo = peso corporal o 0 < kg ≤ 500 en pasos de 0,5); se borra con su registro y cuando el registro deja de ser de gimnasio (trigger). RLS: cada uno lee lo suyo; sin escritura directa (`service_role` sí). `save_log_exercises(p_log_id, p_rows jsonb)` reemplaza las filas de un registro de gimnasio propio (0 a 30; 0 = quitarlas), también de semanas pasadas. `complete_session` suma `p_exercises jsonb` (null = conservar los que tenía al corregir; array = reemplazarlos), en la misma transacción. Nada se redondea en silencio.
- Migración `0027` (ADR 0047): tabla `routine_sessions` (plan fijo: `weekday` 0–6, `sport_id`, `part`; una por día). Cada persona lee lo suyo (RLS) y escribe solo con `save_routine(sesiones)`, que reemplaza todo en una transacción (máx. 6, solo deportes suyos); el servidor solo lee. Sin filas, la app arma la semana.
- Migración `0026` (ADR 0045): `profiles.experience` (`beginner`, `regular` o null = sin responder, se trata como `regular`); la escribe solo su dueño (RLS + `GRANT update` de la columna).
- Migración `0025` (ADR 0042): tabla `rate_limit_hits` (RLS sin políticas, solo `service_role`) y `take_rate_limit(límite, hash, máximo, segundos)`: cuenta y anota un intento en la misma transacción; responde si se permite.
- Migración `0015` (ADR 0018): `planned_sessions.edited_by_user` (la sesión es tuya: se conserva al replanificar), `weekly_plans.target_days_adjust` (ajuste de la meta de días de esa semana; `save_week_plan` lo copia a cada versión nueva), y `edit_week_plan(...)`: guarda una edición en una transacción (candado de la semana, solo la semana actual, plan y estados esperados, cada advertencia debe estar en `p_accepted_rules`, corrige solo los campos cambiados del registro por toque o lo borra, y deja `user_edit` en `plan_changes`). Solo el servidor (`service_role`), después de `validatePlanV2()` + `unacceptedWarnings()`.
- Migración `0012` (ADR 0014): `context_overrides.no_training` y `anchor_date`, restricciones de lugares y origen, y `save_day_adjustment(fecha, filas)`: reemplazo atómico del ajuste de un día; la llama el usuario.
- Migración `0011` (ADR 0013): estado de sincronización por conexión (`last_attempt_at`, `fail_count`, `last_error`), `profiles.calendar_changed_at`, y `replace_calendar_events(...)`: reemplazo atómico de los eventos de una conexión en una ventana; solo `service_role`.
