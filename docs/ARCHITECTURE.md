# Arquitectura — Coach Deportivo Adaptativo

> App móvil (PWA) que planifica tu semana deportiva multideporte (natación, tenis, …),
> registra lo que hiciste y **replanifica automáticamente** según tu cumplimiento real.

## 1. Principios de diseño

1. **El agente propone, las reglas deciden.** El LLM nunca guarda un plan que no pase
   por `validatePlan()` del motor de reglas. Los números (carga, minutos, progresión)
   se calculan en código determinístico y testeado, no en el modelo.
2. **Registrar debe costar < 5 segundos.** Un toque (✅/❌) o una frase en lenguaje natural.
3. **Todo cambio de plan queda auditado** (antes / después / por qué), para poder
   explicarlo y depurar el comportamiento del agente.
4. **Un solo lenguaje (TypeScript) de punta a punta** para minimizar fricción.
5. **Mobile-first**: PWA instalable, con notificaciones push.

## 2. Vista general

```mermaid
flowchart LR
    subgraph Cliente["📱 PWA (Next.js)"]
        UI[Semana / Check-in / Progreso / Chat]
        SW[Service Worker<br/>push + offline básico]
    end

    subgraph Server["☁️ Next.js en Vercel (API routes / Server Actions)"]
        API[API: plans, sessions, logs, chat]
        AG[packages/agent<br/>Orquestador Claude + tools]
        CORE[packages/core<br/>Motor de reglas + métricas]
        CRON[Vercel Cron<br/>replan semanal + recordatorios]
    end

    subgraph Data["🗄️ Supabase"]
        AUTH[Auth]
        DB[(PostgreSQL)]
    end

    LLM[[LLM gratuito (Groq) tras adaptador · ADR 0015]]
    PUSH[[Web Push]]
    GCAL[[iCloud, Google, Outlook<br/>enlaces .ics · fase 2]]

    UI --> API
    API --> CORE
    API --> AG
    AG -- tool use --> CORE
    AG --> LLM
    AG --> DB
    CRON --> AG
    CRON --> PUSH --> SW
    API --> DB
    UI --> AUTH
    AG -. fase 2 .-> GCAL
```

## 3. Componentes

| Componente | Responsabilidad | Tecnología |
|---|---|---|
| `apps/web` | UI, API routes, server actions, cron endpoints | Next.js (App Router), Tailwind, PWA |
| `packages/core` | Motor de reglas, cálculo de carga, validación de planes, métricas de progreso. **Puro, sin I/O.** | TypeScript + Vitest |
| `packages/agent` | Orquestación del agente: prompt de sistema, definición de tools, loop de tool use | `@anthropic-ai/sdk` |
| `supabase/` | Esquema, migraciones, políticas RLS | PostgreSQL |
| Cron | Domingo 20:00: replanificar semana siguiente. Diario: recordatorio de la sesión del día | Vercel Cron |

### ¿Por qué `core` separado del agente?
Es la pieza más importante de la arquitectura. El motor de reglas se puede testear
al 100% sin red ni LLM, y el agente queda acotado a **elegir dentro del espacio válido**
y **explicar**. Si mañana cambias de modelo o de proveedor, las reglas no se tocan.

### Requisitos clave del producto
1. **Entender el calendario**: no solo horas ocupadas, también contexto
   (vacaciones = fuera de casa, examen = semana pesada). Ver ADR 0003.
2. **Honestidad estricta + motivación**: después de cada sesión, qué trabajaste, por qué te hace
   bien y cómo vas progresando, solo con datos reales y sin adular. Ver ADR 0004.
3. **Funciona con o sin reloj inteligente**: fuentes de datos configurables. Ver ADR 0005.
4. **El usuario corrige su contexto conversando o con un toque** (vacaciones con piscina,
   examen sin sobrecarga). Ver ADR 0006.

## 4. Flujos principales

### 4.1 Check-in rápido (sin LLM)
1. Usuario toca ✅ en la sesión del día → `POST /api/sessions/:id/log`
2. Se guarda `session_log` y la sesión queda `done`.
3. `core.computeWeekStatus()` recalcula minutos/carga de la semana → UI actualiza progreso.

### 4.2 Check-in en lenguaje natural (con LLM)
1. "Nadé 1800 m en 42 min, quedé muerto" → `POST /api/chat`
2. Agente llama `log_session({ sport: "swimming", distance_m: 1800, duration_min: 42, rpe: 8 })`
3. Responde con confirmación + dato de progreso ("tu ritmo bajó a 2:20/100 m").

### 4.3 Sesión fallada → replanificación
1. Usuario marca ❌ (o el cron detecta una sesión `pending` vencida).
2. Se dispara `replanWeek(userId, reason)`:
   - `core.getConstraints()` → días disponibles restantes, carga máxima, descanso mínimo.
   - Agente recibe estado + restricciones, llama `propose_plan(...)`.
   - `core.validatePlan()` valida. Si falla, el error vuelve al agente como resultado
     de la tool y reintenta (máx. 3 intentos; si no, fallback determinístico).
   - Se guarda nueva versión del plan + registro en `plan_changes` con la explicación.
3. Push: "Moví tu natación del miércoles al jueves y bajé a 1.500 m. ¿Te sirve?"

### 4.4 Sincronización del calendario
1. Cron (cada pocas horas) + al abrir la app → leer eventos de las próximas 2 semanas (solo lectura).
2. Eventos nuevos o cambiados → aplicar `calendar_rules` del usuario; si ninguna calza,
   clasificar con un modelo pequeño (`busy · away · high_load · active · ignore`).
3. `core.computeAvailability()` = franjas base − `busy` − días `away`, con ajuste por `high_load`.
4. Si cambió la disponibilidad de días con sesiones planificadas → `replanWeek()` (4.3).

### 4.5 Feedback motivacional post-sesión
1. Tras registrar una sesión, `core` calcula progreso y logros nuevos (determinístico).
2. El agente llama `get_progress` + `get_sport_knowledge` y devuelve la **tarjeta post-sesión**
   (JSON estructurado, ver ADR 0004).
3. La UI muestra la tarjeta; si hubo logro, se destaca.

### 4.6 Planificación semanal (cron domingo)
Igual que 4.3, pero con la semana completa: adherencia de la semana pasada
→ `core.nextWeekTargets()` decide si subir, mantener o bajar la carga.

Quien ya tiene un plan lo registra en Ajustes (ADR 0047): `generateWeek` pone cada sesión en su día y solo busca otro
horario para las que no se pudieron hacer.

## 5. Motor de reglas (`packages/core`)

**Unidad de carga:** *session-RPE* = duración (min) × esfuerzo percibido (RPE 1–10).
Es simple, funciona para cualquier deporte y no requiere reloj ni pulsómetro.

Reglas iniciales (configurables en `core/src/rules.ts`):

| Regla | Valor inicial |
|---|---|
| Aumento máx. de carga semanal | +10% vs. promedio de las últimas 2 semanas |
| Si adherencia < 60% | Mantener o bajar objetivo (no castigar acumulando) |
| Días de descanso mínimo | 1 por semana |
| Sesiones intensas seguidas | Máx. 2 |
| Redistribuir sesión fallada | Solo si hay día disponible sin romper reglas; si no, se descarta |
| Meta base de referencia | 150 min/semana actividad moderada (OMS) |

## 6. Seguridad y privacidad
- Supabase **RLS**: cada usuario solo lee/escribe sus filas (`user_id = auth.uid()`).
- `GROQ_API_KEY` y `SUPABASE_SECRET_KEY` solo en el servidor (variables de Vercel).
- Endpoints de cron protegidos con `CRON_SECRET`.
- Límite de mensajes de chat por usuario/día para no agotar el plan gratuito del proveedor (ADR 0015).
- Límite de intentos por correo al entrar y por cuenta al probar links de calendario (`take_rate_limit`, ADR 0042).
- Cada persona puede borrar su cuenta y sus datos desde la app (ADR 0043). Toda tabla nueva con datos de una persona debe
  borrarse en cascada con `profiles`.
- `/privacidad` (pública) dice qué se guarda y quién lo recibe: si cambia eso en el código, cambia la página.

## 7. Observabilidad
- Cada ejecución del agente guarda en `agent_runs`: tokens de entrada/salida, tools llamadas,
  latencia, si la validación falló. Esto te permite **ver cuánto cuesta y cómo razona**.

## 8. Decisiones registradas
Ver `docs/adr/`.
