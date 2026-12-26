// Contratos del dominio. Puro TypeScript, sin dependencias de DB ni LLM.
import type { MuscleGroup } from "./muscles";

export type SportId = "swimming" | "tennis" | (string & {});
export type Intensity = "easy" | "moderate" | "hard";
export type SessionStatus = "pending" | "done" | "skipped" | "moved";

/** Fecha ISO 'YYYY-MM-DD' */
export type ISODate = string;

export interface PlannedSession {
  id?: string;
  date: ISODate;
  sportId: SportId;
  durationMin: number;
  distanceM?: number;
  intensity: Intensity;
  status: SessionStatus;
  /** Para qué sirve la sesión (motor v2, ADR 0017). Opcional: v1 no lo usa. */
  purpose?: Purpose;
  /** Por qué el motor puso esta sesión (ADR 0021). Solo en sesiones del motor: editarla la hace tuya y las pierde. */
  reasons?: PlanReason[];
  /** Plan B (ADR 0021): "fútbol o trote". Si no se arma el partido, haces esto y la sesión cuenta igual. */
  alt?: { sportId: SportId; durationMin: number };
  /** La editaste tú (ADR 0018): el motor la conserva y sus advertencias aceptadas no bloquean al replanificar. */
  editedByUser?: boolean;
  /** La intensidad con que registraste esta sesión, si se sabe cuál es su registro (ADR 0036). No se guarda en el plan. */
  loggedIntensity?: Intensity;
}

/** base: sesión normal · long: la más larga del foco (progresión) · quality: exigente · recovery: suave tras una exigente. */
export type Purpose = "base" | "long" | "quality" | "recovery";

export type DataSource = "manual" | "tap" | "chat" | "import" | "strava" | "garmin" | "apple_health" | "health_connect";

export interface SessionLog {
  /** Id del registro (si viene de la base); permite enlazar un logro con el registro que lo consiguió. */
  id?: string;
  date: ISODate;
  sportId: SportId;
  durationMin: number;
  distanceM?: number;
  /** Desnivel de subida (m), solo trekking (ADR 0019). */
  elevationGainM?: number;
  /** Nombre del cerro o ruta, solo trekking (ADR 0020). */
  routeName?: string;
  /** Intensidad registrada (tenis 1–3 → easy/moderate/hard; natación sin distancia). */
  intensity?: Intensity;
  /** Esfuerzo percibido 1–10 */
  rpe?: number;
  source: DataSource;
  /** Campos opcionales que solo llegan con reloj (ADR 0005) */
  watch?: {
    avgHr?: number;
    maxHr?: number;
    calories?: number;
    poolLengthM?: number;
    strokes?: number;
    swolf?: number;
  };
}

export interface WeeklyPlan {
  weekStart: ISODate;
  targetMinutes: number;
  targetLoad: number;
  sessions: PlannedSession[];
  rationale?: string;
}

export interface AvailabilitySlot {
  /** 0 = lunes … 6 = domingo */
  weekday: number;
  startTime: string; // 'HH:mm'
  endTime: string;
}

export interface WeekStatus {
  minutesDone: number;
  loadDone: number;
  adherence: number; // 0..1 (sesiones done / sesiones vencidas)
  remainingSessions: PlannedSession[];
}

export interface Constraints {
  /** Lunes de la semana que se planifica. */
  weekStart: ISODate;
  /** Desde qué día se puede planificar (días anteriores ya pasaron y no se revisan). */
  fromDate: ISODate;
  availableDates: ISODate[];
  maxWeeklyLoad: number;
  minRestDays: number;
  maxConsecutiveHardDays: number;
  /** Días intensos seguidos con que terminó la semana anterior (para no encadenar más). */
  carryHardStreak?: number;
  /** Días fuera de casa (calendario): ahí no van deportes de `placeBoundSports`. */
  awayDates?: ISODate[];
  /** Días sin intensidad alta (examen/interrogación ese día o el siguiente). */
  noHardDates?: ISODate[];
  /** Deportes que necesitan un lugar propio (piscina, cancha). */
  placeBoundSports?: SportId[];
  /** En un día fuera de casa, deportes con lugar que SÍ se pueden hacer (ej. el hotel tiene piscina). */
  awayAllowedSports?: Record<ISODate, SportId[]>;
  /** Días de la semana con examen (solo si hay alguno). */
  examDates?: ISODate[];
  /** Minutos del hueco libre más largo de cada día disponible con franjas. */
  freeMinutes?: Record<ISODate, number>;
}

export interface Violation {
  rule: string;
  message: string;
  sessionIndex?: number;
}

export type ValidationResult = { ok: true } | { ok: false; violations: Violation[] };

/**
 * Razón de una decisión del motor (ADR 0021, P2): código y datos, sin texto (la web la traduce).
 * Solo describe lo que el motor realmente hizo.
 */
export type PlanReason =
  /** Es una sesión de tu plan fijo, en su día (ADR 0047). */
  | { code: "routine"; sportId: SportId }
  /** Sesión de tu plan fijo que no quedó en su día habitual (`weekday`, 0 = lunes): va en otro de tus horarios (ADR 0047). */
  | { code: "routine_moved"; sportId: SportId; weekday: number }
  /** Se eligió entre tus horarios sin pegarlo a otra sesión de la semana (hay un día libre antes y después). */
  | { code: "spread" }
  /** Se eligió entre tus horarios, pero con tu meta y tus horarios quedó al lado de otra sesión. */
  | { code: "available" }
  | { code: "focus"; sportId: SportId }
  /** Tus otros deportes se turnan. */
  | { code: "rotation"; sportId: SportId }
  | { code: "only_sport"; sportId: SportId }
  /** El deporte previsto no se podía hacer ese día (estás fuera y no hay el lugar): se eligió uno posible. */
  | { code: "place"; sportId: SportId }
  /** Otro día no tenía el lugar del deporte previsto y el motor reacomodó la semana: este día recibió este deporte. */
  | { code: "place_shift"; sportId: SportId }
  /** El deporte previsto (fútbol) no tenía plan B posible ese día: va este otro. */
  | { code: "no_plan_b"; sportId: SportId }
  /** Llevas `days` días sin este deporte (≥14): retómalo para no perder lo ganado (F44–F46). */
  | { code: "resume"; sportId: SportId; days: number }
  /** Fortalecimiento 1 día por semana (decisión del dueño; la OMS recomienda 2, F1). */
  | { code: "strength"; sportId: SportId }
  /** Con 2 sesiones nuevas, una es de otro deporte: la variedad ayuda a sostener el hábito (F47, F48). */
  | { code: "variety"; sportId: SportId }
  /** No cabían todos tus deportes y se eligió este por los grupos que no habías trabajado en 7 días (ADR 0040). */
  | { code: "muscles"; sportId: SportId; groups: MuscleGroup[] }
  /** Se cambió el orden de la semana para repetir menos los mismos músculos en días seguidos (criterio práctico). */
  | { code: "zone" }
  /** Deporte difícil de coordinar (fútbol): va con un plan B que no necesita compañero. */
  | { code: "plan_b"; sportId: SportId }
  /** Ese día no cabía entero el partido que tocaba: va este otro deporte (ADR 0038). */
  | { code: "no_time"; sportId: SportId }
  /** Hay un examen ese día o más adelante en la semana: carga baja (ADR 0038). */
  | { code: "exam_week" }
  /** Más corta para caber en el hueco libre más largo del día (ADR 0038). */
  | { code: "fits"; freeMin: number }
  | { code: "hard" }
  | { code: "recovery" }
  | { code: "moderate" }
  /** Suave porque recién empiezas (ADR 0045). */
  | { code: "starting" }
  | { code: "long"; typicalMin: number; durationMin: number }
  /** Más corta que tu duración típica por el tope de +10% sobre tu sesión más larga de 30 días (F24), redondeado hacia abajo (ADR 0026). */
  | { code: "capped"; recentMaxMin: number; durationMin: number; /** El hueco del día, si es menor que el tope. */ roomMin?: number }
  /** Al redondear no hubo sesión larga: puedes llegar a `maxMin` (el tope exacto) para que el tope suba (ADR 0026). */
  | { code: "stretch"; recentMaxMin: number; maxMin: number };
