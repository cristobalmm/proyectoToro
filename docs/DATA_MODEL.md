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
| `profiles` | Nombre, zona horaria, meta semanal (min), nivel | 1:1 con `auth.users` |
| `sports` | Catálogo: natación, tenis, … con unidad de métrica (m, sets, km) | Global, seed |
| `user_sports` | Qué deportes practica el usuario, preferencia, duración típica | |
| `availability` | Franjas disponibles por día de la semana | Fase 2: reemplazable por Google Calendar |
| `weekly_plans` | Plan de una semana: objetivo de minutos y carga, `version`, `rationale` | Una fila por versión |
| `planned_sessions` | Sesión planificada: fecha, deporte, duración/distancia, intensidad, `status` | `pending · done · skipped · moved` |
| `session_logs` | Lo que realmente hiciste: duración, distancia, RPE, notas, `source` | Puede existir sin sesión planificada |
| `plan_changes` | Antes/después (jsonb), motivo, explicación del agente | Auditoría |
| `agent_runs` | Tokens, tools usadas, latencia, errores de validación | Observabilidad y costo |
| `push_subscriptions` | Endpoint y llaves de Web Push | |

El SQL está en `supabase/migrations/0001_init.sql`.
