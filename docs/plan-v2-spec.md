# Especificación del motor v2 (paso v2-2, ADR 0017)

Módulo puro: `packages/core/src/planner.ts`. Convive con v1 (`plan.ts`, `rules.ts`) hasta el paso v2-3.

## Constantes `PLAN_V2`
- `HARD_EVERY = 3`: como máximo `floor(sesionesActivas / 3)` sesiones exigentes en la semana.
- `SPIKE_FACTOR = 1.1`: ninguna sesión por hacer de un deporte puede durar más que `floor(maxReciente × 1,1)`.
- `RECENT_DAYS = 30`: ventana del máximo reciente.
- `MIN_REST_DAYS = 1`: días sin entrenar en la semana.
- `LONG_MAX_FACTOR = 1.25`: la sesión larga dura como máximo 25% más que tu duración típica (decisión de producto).
- `FOCUS_SHARE`: con deporte foco y otros deportes, el foco recibe `k − floor(k / 3)` de las `k` sesiones nuevas.
- Topes de v1 que se mantienen: `RULES.maxSessionMinutes` (300), `RULES.maxDailyMinutes` (180), `RULES.maxSessionsPerDay` (2).

## Tipos
```ts
type Purpose = "base" | "long" | "quality" | "recovery";
// PlannedSession gana `purpose?: Purpose` (opcional; v1 no lo usa).

interface PlanContextV2 {
  weekStart: ISODate;            // lunes
  fromDate: ISODate;             // hoy: antes de esto no se planifica
  availableDates: ISODate[];     // días con horario disponible desde fromDate
  awayDates?: ISODate[];
  noHardDates?: ISODate[];
  placeBoundSports?: SportId[];
  awayAllowedSports?: Record<ISODate, SportId[]>;
  prevHardDate?: ISODate | null; // exigente del domingo anterior; cualquier otra fecha se ignora (igual en generador y validador)
  recentMaxMin?: Partial<Record<SportId, number>>; // sesión más larga por deporte en los 30 días previos; < 1 min = sin historial
}

interface GeneratePlanV2Input {
  targetDays: number;            // 1..7
  sports: { sportId: SportId; typicalDurationMin: number }[]; // orden de preferencia
  focusSportId?: SportId | null; // debe estar en `sports` para contar
  context: PlanContextV2;
  existingSessions?: PlannedSession[]; // se conservan tal cual (pasadas, hechas, omitidas y editadas por el usuario)
  trainedDates?: ISODate[];      // días de esta semana con un registro válido (también fuera del plan)
}

interface GeneratePlanV2Result {
  sessions: PlannedSession[];    // SOLO las nuevas, ordenadas por fecha
  shortBy: number;               // días que faltan para la meta aunque se cumpla todo (0 si alcanza)
}

type PlanCheck = { rule: string; message: string; level: "block" | "warn"; sessionIndex?: number };
interface PlanValidationV2 { ok: boolean; blocks: PlanCheck[]; warnings: PlanCheck[] } // ok = sin blocks ni warnings
```

## `recentMaxBySport(logs, fromDate)`
Máximo de `durationMin` por deporte entre los registros válidos (`isValidLog`) con fecha en `[fromDate − 30, fromDate)`.

## `generatePlanV2(input)`
1. **Días ya cubiertos** = fechas de sesiones existentes que cuentan ∪ `trainedDates`, dentro de la semana.
   **Cuenta** = `done`, o `pending` con fecha ≥ `fromDate`. Una `pending` de un día pasado es una sesión que
   faltaste: no cuenta (así el plan se adapta). Lo mismo en `validatePlanV2` para las reglas agregadas.
   `needed = max(0, targetDays − cubiertos)`. Si `targetDays` no es entero 1..7 o no hay deportes válidos → `{ sessions: [], shortBy: … }`
   (con targetDays inválido, shortBy 0).
2. **Candidatos**: `availableDates` ≥ `fromDate`, sin sesión existente ese día, donde algún deporte se puede hacer
   (regla away como en v1). Capacidad: `7 − MIN_REST_DAYS − |días cubiertos|`.
3. **Días**: `k = min(needed, candidatos, capacidad)`, elegidos maximizando la separación con los días ya ocupados
   (mismo criterio que v1: mayor distancia mínima; en empate, el más temprano).
4. **Deportes**: con foco válido y otros deportes, el foco recibe `k − floor(k/3)` sesiones; el resto rota entre los
   demás en orden de preferencia. Sin foco: rota todos en orden. Si un deporte no se puede hacer un día (fuera de casa),
   se reasigna por emparejamiento; si no hay asignación posible con esa mezcla, se usa cualquier deporte posible.
5. **Intensidad**: `hardAllowed = floor((activasExistentes + k) / 3) − exigentesExistentes` (mínimo 0).
   Se asigna "hard" (purpose "quality") a sesiones nuevas del **foco** (o de cualquier deporte si no hay foco), en orden
   de fecha, solo si: el día no está en `noHardDates`, y no hay otra exigente (existente, nueva o `prevHardDate`) el día
   anterior ni el siguiente. El día siguiente a una exigente, la sesión nueva es "easy" (purpose "recovery").
   El resto "moderate" (purpose "base").
6. **Duración**: `base = round(typicalDurationMin)` limitada a `[1, min(300, 180)]`. Si hay `recentMaxMin[deporte] > 0`,
   tope `cap = floor(max × 1,1)`: si `base ≤ cap`, la duración es `base`; si no, el mayor múltiplo de 5 ≤ `cap` (ADR 0026;
   con `cap < 10`, `cap`).
   **Progresión**: si hay foco con máximo reciente, UNA sesión nueva **base** del foco (ni exigente ni de recuperación;
   la de fecha más tardía) es
   "long": el mayor múltiplo de 5 ≤ `min(cap, 180, base × 1,25)` si eso supera `base`; si no, queda como base.
7. `shortBy = max(0, targetDays − cubiertos − k)`.
8. **Garantía**: `validatePlanV2([...existentes, ...nuevas])` no tiene blocks ni warnings causados por sesiones nuevas
   (property test con semillas, como v1).

## `validatePlanV2(sessions, context)`
Forma (block, igual que v1): contexto inválido, `invalid_session`, `outside_week`, `invalid_duration` (entero 1..300).
Por sesión `pending` con fecha ≥ fromDate:
- `away_from_home` (block).
- `pending_in_past`: `pending` con fecha < fromDate **solo si** se marca como nueva — no aplica en v2-2 (se omite).
- `date_not_available` (warn): fuera de `availableDates`.
- `no_hard_day` (warn): exigente en `noHardDates`.
- `session_spike` (warn): `durationMin > floor(recentMaxMin[deporte] × 1,1)` cuando existe ese máximo.
Agregadas sobre las que **cuentan** (`done`, o `pending` desde `fromDate`), con la regla de v1 "el pasado es contexto": si lo pasado ya la viola,
solo se reporta si lo futuro la empeora.
- `too_much_in_one_day` (block): > 2 sesiones o > 180 min en un día.
- `hard_back_to_back` (warn): dos exigentes en días seguidos (incluye `prevHardDate` → lunes). Empeora si una futura exigente
  queda junto a otra exigente.
- `too_many_hard` (warn): exigentes > `floor(activas / 3)`. Empeora si hay alguna futura exigente.
- `not_enough_rest_days` (warn): menos de 1 día sin sesión activa. Empeora si una futura ocupa un día libre.
Mensajes en español de Chile, con el día de la semana ("El martes 8…") y explicando el porqué y de dónde sale la regla
(p. ej., el aviso de aumento brusco dice que la evidencia es de corredores).
Contexto inválido: el validador bloquea (`invalid_context`) y el generador no produce nada. Intensidades se validan con
`Object.hasOwn` (no `in`, que acepta claves heredadas como "constructor").

## `adaptCheck(input)` (paso v2-4)
`{ planDay, today, sessions, trainedDates } → { adapt, reasons: ("missed" | "extra_day")[] }`
- No adapta si alguna fecha es inválida o `planDay ≥ today` (como máximo una vez al día).
- Ventana `[planDay, today)`.
- `missed`: sesión `pending` o `skipped` en la ventana, en un día **sin** registro válido.
- `extra_day`: día de la ventana con registro válido y sin sesión `done` ni `pending`.
- Orden fijo: `missed` antes que `extra_day`. `moved` se ignora.
- Con `weekStart`, la ventana empieza en `max(planDay, weekStart)`.
- Una sesión `moved` no cubre su día. Hacer la sesión del miércoles el martes da `extra_day` el martes (es cierto).
