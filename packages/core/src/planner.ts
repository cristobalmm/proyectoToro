import { addDays, datesOfWeek, isIsoDate, weekdayOf } from "./dates";
import { isValidLog } from "./metrics";
import { overlapOf, SPORT_MUSCLES, type MuscleGroup } from "./muscles";
import { INTENSITY_RPE, RULES } from "./rules";
import type { ISODate, Intensity, PlanReason, PlannedSession, Purpose, SessionLog, SessionStatus, SportId } from "./types";

/**
 * Motor de planes v2 (ADR 0017). Puro: sin I/O.
 * - Tus horarios son opciones; tu frecuencia (días por semana) es la meta.
 * - Mayoría de sesiones suaves o moderadas, como máximo 1 exigente cada 3, nunca dos exigentes seguidas.
 * - Ninguna sesión más de 10% más larga que tu máxima de ese deporte en 30 días (F24).
 * Fuentes y su fuerza: docs/research/conocimiento-deportes.md §5. Especificación: docs/plan-v2-spec.md.
 */
export const PLAN_V2 = {
  HARD_EVERY: 3,
  SPIKE_FACTOR: 1.1,
  RECENT_DAYS: 30,
  MIN_REST_DAYS: 1,
  /** La sesión larga crece como máximo 25% sobre tu duración típica (decisión de producto, ADR 0017). */
  LONG_MAX_FACTOR: 1.25,
  /** Días sin un deporte para darle prioridad (retomar, ADR 0021; F44–F46). */
  RESUME_AFTER_DAYS: 14,
  /** Las duraciones que calcula el motor van en múltiplos de 5 min, siempre hacia abajo (ADR 0026). */
  ROUND_TO_MIN: 5,
  /** Deportes sin impacto: desde este máximo reciente, el tope deja subir al menos `ROUND_TO_MIN` minutos (ADR 0037). */
  LOW_IMPACT_FROM_MIN: 10,
  /** Hasta tu último examen de la semana, las sesiones duran 70% de lo que tocaría (ADR 0038)… */
  EXAM_FACTOR: 0.7,
  /** …sin bajar de aquí: más corto ya no vale el viaje. */
  EXAM_MIN_MIN: 20,
} as const;

const WEEKDAYS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
/** "el miércoles 9": fechas legibles en los mensajes. */
function dayLabel(d: ISODate): string {
  return `el ${WEEKDAYS[weekdayOf(d)]} ${Number(d.slice(8, 10))}`;
}

/** Contexto mínimo válido: semana que parte en lunes y "hoy" con fecha real. */
function validContext(ctx: PlanContextV2): boolean {
  return isIsoDate(ctx.weekStart) && weekdayOf(ctx.weekStart) === 0 && isIsoDate(ctx.fromDate);
}

/** Solo cuenta la exigente del domingo anterior: es la única que puede quedar pegada al lunes. */
export function prevHardOf(ctx: PlanContextV2): ISODate | null {
  return ctx.prevHardDate && ctx.prevHardDate === addDays(ctx.weekStart, -1) ? ctx.prevHardDate : null;
}

/** Deportes de fortalecimiento (ADR 0021: 1 día por semana si tienes alguno). */
export const STRENGTH_SPORTS: readonly SportId[] = ["gym", "bodyweight"];

/** Días hacia atrás que miran los músculos para repartir los turnos (ADR 0040). */
export const MUSCLE_DAYS = 7;

/** Grupos principales de un deporte planificado. Gimnasio y peso corporal dependen de los ejercicios: no se sabe aún. */
function sportGroups(sportId: SportId): MuscleGroup[] {
  return (Object.hasOwn(SPORT_MUSCLES, sportId) ? SPORT_MUSCLES[sportId]?.main : undefined) ?? [];
}

/** Deportes que el motor nunca propone solos (difíciles de coordinar): siempre van con un plan B (ADR 0021). */
export const PLAN_B_SPORTS: readonly SportId[] = ["football"];

/**
 * Deportes que duran lo que dura el partido (o la hora de cancha): el motor nunca los alarga ni sugiere subirles
 * minutos. Para progresar en ellos se suman días (ADR 0037).
 */
export const FIXED_DURATION_SPORTS: readonly SportId[] = ["tennis", "football"];

/** Deportes sin impacto repetido: el tope de +10% viene de corredores y aquí deja subir de a 5 minutos (ADR 0037). */
export const LOW_IMPACT_SPORTS: readonly SportId[] = ["swimming", "gym", "bodyweight"];

export type LoggedIntensity = Partial<Record<ISODate, Partial<Record<SportId, Intensity>>>>;

export interface PlanContextV2 {
  weekStart: ISODate;
  fromDate: ISODate;
  availableDates: ISODate[];
  awayDates?: ISODate[];
  noHardDates?: ISODate[];
  placeBoundSports?: SportId[];
  awayAllowedSports?: Record<ISODate, SportId[]>;
  /** Última sesión exigente antes de la semana (para no encadenarla con el lunes). */
  prevHardDate?: ISODate | null;
  /**
   * Intensidad que registraste, por día y deporte (la más alta si hay varias). Manda sobre la planificada: una moderada
   * que resultó exigente cuenta como exigente (ADR 0036).
   */
  loggedIntensity?: LoggedIntensity;
  /** Sesión más larga por deporte en los 30 días previos a `fromDate`. */
  recentMaxMin?: Partial<Record<SportId, number>>;
  /** Días de carga baja: del lunes a tu último examen de la semana (ADR 0038). */
  lightDates?: ISODate[];
  /** Hueco libre más largo de cada día, en minutos. Un día que no aparece no tiene límite conocido (ADR 0038). */
  freeMinutes?: Record<ISODate, number>;
  /** Grupos principales que trabajaste cada día, desde 7 días antes de `fromDate` (ADR 0040). Sin esto, se rota por preferencia. */
  musclesByDate?: Record<ISODate, MuscleGroup[]>;
}

export interface GeneratePlanV2Input {
  targetDays: number;
  sports: { sportId: SportId; typicalDurationMin: number }[];
  focusSportId?: SportId | null;
  context: PlanContextV2;
  existingSessions?: PlannedSession[];
  trainedDates?: ISODate[];
  /** Deportes que necesitan compañero (catálogo): no sirven de plan B. */
  partnerSports?: SportId[];
  /** Última fecha con un registro de cada deporte (retomar, ADR 0021). */
  lastDoneBySport?: Partial<Record<SportId, ISODate>>;
  /** Recién empieza (`isStarting`, ADR 0045): todo suave, sin exigentes ni sesión larga. */
  starting?: boolean;
}

export interface GeneratePlanV2Result {
  /** Solo las sesiones nuevas, ordenadas por fecha. */
  sessions: PlannedSession[];
  /** Días que faltarían para la meta aunque se cumpla todo (0 si alcanza). */
  shortBy: number;
}

export type PlanCheck = {
  rule: string;
  message: string;
  level: "block" | "warn" | "info";
  /** La sesión que la causa (reglas por sesión). */
  sessionIndex?: number;
  /** Las sesiones futuras que la causan o la empeoran (reglas globales, ADR 0018 §3). */
  sessionIndexes?: number[];
};
export interface PlanValidationV2 {
  /** Sin bloqueos ni advertencias (los avisos no cuentan). */
  ok: boolean;
  blocks: PlanCheck[];
  warnings: PlanCheck[];
  /** Avisos informativos: no bloquean ni piden confirmación (p. ej. exigentes tuyas de más, ADR 0018 §2). */
  notices: PlanCheck[];
}

/**
 * Tope de duración por sesión según el máximo reciente (o Infinity si no hay historial): +10%, y en deportes sin
 * impacto al menos +5 min, para que con sesiones de 45 min también se pueda crecer (ADR 0037).
 */
export function spikeCap(recentMax: number | undefined, sportId?: SportId): number {
  // Con un máximo menor a 1 minuto el tope sería 0: se trata como "sin historial".
  if (recentMax === undefined || !Number.isFinite(recentMax) || recentMax < 1) return Number.POSITIVE_INFINITY;
  const cap = Math.floor(recentMax * PLAN_V2.SPIKE_FACTOR);
  const lowImpact = sportId !== undefined && LOW_IMPACT_SPORTS.includes(sportId) && recentMax >= PLAN_V2.LOW_IMPACT_FROM_MIN;
  return lowImpact ? Math.max(cap, Math.floor(recentMax) + PLAN_V2.ROUND_TO_MIN) : cap;
}

/** Mayor múltiplo de 5 que no pasa `min` (ADR 0026). Bajo 10 min no se redondea: recortaría hasta la mitad (o a 0). */
export function roundDown(min: number): number {
  return min < 2 * PLAN_V2.ROUND_TO_MIN ? min : Math.floor(min / PLAN_V2.ROUND_TO_MIN) * PLAN_V2.ROUND_TO_MIN;
}

/** Lo que el motor propone cuando manda el tope: `spikeCap` redondeado hacia abajo (ADR 0026). */
export function roundedSpikeCap(recentMax: number | undefined, sportId?: SportId): number {
  const cap = spikeCap(recentMax, sportId);
  return Number.isFinite(cap) ? roundDown(cap) : cap;
}

/** Tu duración típica tal cual si cabe bajo el tope; si no, el tope redondeado (ADR 0026). */
function plannedDuration(typical: number, recentMax: number | undefined, sportId: SportId): number {
  return Math.max(1, typical <= spikeCap(recentMax, sportId) ? typical : roundedSpikeCap(recentMax, sportId));
}

type DayLimits = Pick<PlanContextV2, "recentMaxMin" | "lightDates" | "freeMinutes">;

/** Minutos del hueco libre más largo de ese día, o Infinity si no se sabe. */
export function roomOn(ctx: Pick<PlanContextV2, "freeMinutes">, date: ISODate): number {
  const free = ctx.freeMinutes?.[date];
  return free !== undefined && Number.isFinite(free) && free >= 1 ? Math.floor(free) : Number.POSITIVE_INFINITY;
}

/** ¿Hay tiempo ese día? Un partido va entero o no va; lo demás se puede acortar (ADR 0038). */
export function hasTimeOn(ctx: DayLimits, sportId: SportId, typical: number, date: ISODate): boolean {
  return !FIXED_DURATION_SPORTS.includes(sportId) || plannedDuration(typical, ctx.recentMaxMin?.[sportId], sportId) <= roomOn(ctx, date);
}

/** Lo que dura una sesión normal ese día: tu típica bajo el tope, más corta antes de un examen y dentro del hueco (ADR 0038). */
export function durationOn(ctx: DayLimits, sportId: SportId, typical: number, date: ISODate): number {
  const planned = plannedDuration(typical, ctx.recentMaxMin?.[sportId], sportId);
  if (FIXED_DURATION_SPORTS.includes(sportId)) return planned;
  // El épsilon evita que 0.7 × n quede un pelo bajo el entero y el redondeo quite 5 min de más.
  const light = () => Math.max(PLAN_V2.EXAM_MIN_MIN, roundDown(Math.floor(planned * PLAN_V2.EXAM_FACTOR + 1e-9)));
  const wanted = ctx.lightDates?.includes(date) ? Math.min(planned, light()) : planned;
  const room = roomOn(ctx, date);
  return wanted <= room ? wanted : roundDown(room);
}

/** Sesión más larga por deporte en `[fromDate − 30, fromDate)`, solo registros válidos. */
export function recentMaxBySport(logs: SessionLog[], fromDate: ISODate): Partial<Record<SportId, number>> {
  const from = addDays(fromDate, -PLAN_V2.RECENT_DAYS);
  const out: Partial<Record<SportId, number>> = {};
  for (const l of logs) {
    if (!isValidLog(l) || l.date < from || l.date >= fromDate) continue;
    out[l.sportId] = Math.max(out[l.sportId] ?? 0, l.durationMin);
  }
  return out;
}

const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const STATUSES: SessionStatus[] = ["pending", "done", "skipped", "moved"];
/** Intensidad real de una sesión: la registrada si está hecha y la dijiste; si no, la planificada (ADR 0036). */
export function effectiveIntensity(s: PlannedSession, ctx: PlanContextV2): Intensity {
  if (s.status !== "done") return s.intensity;
  // Su propio registro primero: con dos sesiones del mismo deporte en un día, cada una vale por la suya.
  if (s.loggedIntensity) return s.loggedIntensity;
  const day = ctx.loggedIntensity?.[s.date];
  return day?.[s.sportId] ?? (s.alt ? day?.[s.alt.sportId] : undefined) ?? s.intensity;
}
/** Días con algún registro exigente, esté o no en el plan. */
export function loggedHardDates(ctx: PlanContextV2): ISODate[] {
  return Object.entries(ctx.loggedIntensity ?? {}).flatMap(([d, day]) => (Object.values(day ?? {}).includes("hard") ? [d] : []));
}

/**
 * ¿La sesión cuenta como entrenamiento? Hechas siempre; pendientes solo desde hoy.
 * Una pendiente de un día que ya pasó es una sesión que faltaste: no ocurrió (así el plan se adapta).
 */
export function counts(s: PlannedSession, fromDate: ISODate): boolean {
  return s.status === "done" || (s.status === "pending" && s.date >= fromDate);
}

type Aggregate = {
  rule: string;
  level: "block" | "warn";
  message: string;
  fails: (list: PlannedSession[]) => boolean;
  /** Si el pasado ya viola la regla: ¿lo futuro la empeora? */
  worsens: (past: PlannedSession[], future: PlannedSession[]) => boolean;
  /** Sesiones futuras que la causan o la empeoran (para saber si son tuyas, ADR 0018 §3). */
  involved: (past: PlannedSession[], future: PlannedSession[]) => PlannedSession[];
};

/**
 * Validación con dos niveles (ADR 0017 §3). Bloqueo: nunca se guarda. Advertencia: solo si el usuario la acepta
 * al editar; el motor nunca genera advertencias.
 */
export function validatePlanV2(sessions: PlannedSession[], ctx: PlanContextV2): PlanValidationV2 {
  const blocks: PlanCheck[] = [];
  const warnings: PlanCheck[] = [];
  const notices: PlanCheck[] = [];
  const result = () => ({ ok: blocks.length === 0 && warnings.length === 0, blocks, warnings, notices });

  if (!validContext(ctx)) {
    blocks.push({ rule: "invalid_context", level: "block", message: "El contexto del plan no es válido." });
    return result();
  }

  const weekEnd = addDays(ctx.weekStart, 7);
  const available = new Set(ctx.availableDates);
  const noHard = new Set(ctx.noHardDates ?? []);
  const away = new Set(ctx.awayDates ?? []);
  const placeBound = new Set(ctx.placeBoundSports ?? []);
  let malformed = false;

  sessions.forEach((s, i) => {
    const shapeOk =
      // hasOwn: `in` aceptaría claves heredadas como "constructor".
      isIsoDate(s.date) && Object.hasOwn(INTENSITY_RPE, s.intensity) && STATUSES.includes(s.status) &&
      typeof s.sportId === "string" && s.sportId.length > 0;
    if (!shapeOk) {
      malformed = true;
      blocks.push({ rule: "invalid_session", level: "block", message: `La sesión ${i + 1} tiene datos inválidos.`, sessionIndex: i });
      return;
    }
    if (s.date < ctx.weekStart || s.date >= weekEnd) {
      malformed = true;
      blocks.push({ rule: "outside_week", level: "block", message: `La sesión ${i + 1} no es de esta semana.`, sessionIndex: i });
    }
    if (!Number.isInteger(s.durationMin) || s.durationMin < 1 || s.durationMin > RULES.maxSessionMinutes) {
      malformed = true;
      blocks.push({
        rule: "invalid_duration",
        level: "block",
        message: `La sesión ${i + 1} debe durar entre 1 y ${RULES.maxSessionMinutes} minutos.`,
        sessionIndex: i,
      });
    }
    if (s.status !== "pending" || s.date < ctx.fromDate) return;

    if (away.has(s.date) && placeBound.has(s.sportId) && !(ctx.awayAllowedSports?.[s.date] ?? []).includes(s.sportId)) {
      blocks.push({ rule: "away_from_home", level: "block", message: `${cap1(dayLabel(s.date))} estás fuera de casa y no hay dónde hacer esa sesión.`, sessionIndex: i });
    }
    if (!available.has(s.date)) {
      warnings.push({ rule: "date_not_available", level: "warn", message: `${cap1(dayLabel(s.date))} no está entre tus horarios disponibles.`, sessionIndex: i });
    }
    if (s.intensity === "hard" && noHard.has(s.date)) {
      warnings.push({ rule: "no_hard_day", level: "warn", message: `${cap1(dayLabel(s.date))} es un día cargado (una evaluación cerca o un ajuste tuyo): mejor nada exigente.`, sessionIndex: i });
    }
    const room = roomOn(ctx, s.date);
    if (s.durationMin > room) {
      warnings.push({ rule: "no_room", level: "warn", message: `${cap1(dayLabel(s.date))} tu hueco libre más largo es de ${room} min y esta sesión dura ${s.durationMin}.`, sessionIndex: i });
    }
    const cap = spikeCap(ctx.recentMaxMin?.[s.sportId], s.sportId);
    if (s.durationMin > cap) {
      warnings.push({
        rule: "session_spike",
        level: "warn",
        message: `Esta sesión es un salto grande frente a tu sesión más larga de este deporte en 30 días (tope: ${cap} min). En corredores, un salto así se asocia a más lesiones; aquí lo aplicamos por precaución.`,
        sessionIndex: i,
      });
    }
  });
  if (malformed) return result();

  const isHard = (s: PlannedSession) => effectiveIntensity(s, ctx) === "hard";
  // Exigente que armó el motor (las tuyas no cuentan para "demasiadas exigentes", ADR 0018 §2).
  const isEngineHard = (s: PlannedSession) => isHard(s) && s.editedByUser !== true;
  const active = sessions.filter((s) => counts(s, ctx.fromDate));
  const isPast = (s: PlannedSession) => s.date < ctx.fromDate || s.status === "done";
  const past = active.filter(isPast);
  const future = active.filter((s) => !isPast(s));
  const prevHard = prevHardOf(ctx);

  const hardDates = (list: PlannedSession[]) => {
    const set = new Set([...list.filter(isHard).map((s) => s.date), ...loggedHardDates(ctx)]);
    if (prevHard) set.add(prevHard);
    return set;
  };
  const hasAdjacentHard = (list: PlannedSession[]) => {
    const set = hardDates(list);
    return datesOfWeek(ctx.weekStart).some((d) => set.has(d) && set.has(addDays(d, -1)));
  };

  const checks: Aggregate[] = [
    {
      rule: "too_much_in_one_day",
      level: "block",
      message: `Máximo ${RULES.maxSessionsPerDay} sesiones o ${RULES.maxDailyMinutes} minutos por día.`,
      fails: (list) =>
        datesOfWeek(ctx.weekStart).some((d) => {
          const day = list.filter((s) => s.date === d);
          return day.length > RULES.maxSessionsPerDay || day.reduce((m, s) => m + s.durationMin, 0) > RULES.maxDailyMinutes;
        }),
      worsens: (p, f) =>
        f.some((x) => {
          const day = [...p, ...f].filter((s) => s.date === x.date);
          return day.length > RULES.maxSessionsPerDay || day.reduce((m, s) => m + s.durationMin, 0) > RULES.maxDailyMinutes;
        }),
      involved: (p, f) =>
        f.filter((x) => {
          const day = [...p, ...f].filter((s) => s.date === x.date);
          return day.length > RULES.maxSessionsPerDay || day.reduce((m, s) => m + s.durationMin, 0) > RULES.maxDailyMinutes;
        }),
    },
    {
      rule: "hard_back_to_back",
      level: "warn",
      message: "Dos sesiones exigentes en días seguidos: deja al menos 48 horas entre ellas para recuperarte.",
      fails: hasAdjacentHard,
      worsens: (p, f) => {
        const set = hardDates([...p, ...f]);
        return f.some((x) => isHard(x) && (set.has(addDays(x.date, -1)) || set.has(addDays(x.date, 1))));
      },
      involved: (p, f) => {
        const set = hardDates([...p, ...f]);
        return f.filter((x) => isHard(x) && (set.has(addDays(x.date, -1)) || set.has(addDays(x.date, 1))));
      },
    },
    {
      rule: "too_many_hard",
      level: "warn",
      message: `Demasiadas sesiones exigentes: como máximo 1 de cada ${PLAN_V2.HARD_EVERY}. La mayoría debería ser suave o moderada.`,
      // Solo las exigentes del motor: las tuyas son tu decisión (ADR 0018 §2; abajo se avisan).
      fails: (list) => list.filter(isEngineHard).length > Math.floor(list.length / PLAN_V2.HARD_EVERY),
      worsens: (_p, f) => f.some(isEngineHard),
      involved: (_p, f) => f.filter(isEngineHard),
    },
    {
      rule: "not_enough_rest_days",
      level: "warn",
      message: `Deja al menos ${PLAN_V2.MIN_REST_DAYS} día sin entrenar en la semana.`,
      fails: (list) => 7 - new Set(list.map((s) => s.date)).size < PLAN_V2.MIN_REST_DAYS,
      worsens: (p, f) => f.some((x) => !p.some((y) => y.date === x.date)),
      involved: (p, f) => f.filter((x) => !p.some((y) => y.date === x.date)),
    },
  ];

  for (const c of checks) {
    if (!c.fails(active)) continue;
    // El pasado es contexto: si ya violaba la regla, solo cuenta si lo futuro la empeora (ADR 0011).
    if (c.fails(past) && !c.worsens(past, future)) continue;
    // Por identidad y recorriendo la entrada: si el mismo objeto aparece dos veces, ambos índices cuentan.
    const involved = new Set(c.involved(past, future));
    const sessionIndexes = sessions.flatMap((x, i) => (involved.has(x) ? [i] : []));
    (c.level === "block" ? blocks : warnings).push({ rule: c.rule, level: c.level, message: c.message, sessionIndexes });
  }

  // Exigentes tuyas por sobre 1 de cada 3: no es advertencia, pero se dice con honestidad (ADR 0018 §2).
  // Si el exceso ya es del motor, lo dice too_many_hard: no se repite.
  const hardTotal = active.filter(isHard).length;
  const hardMax = Math.floor(active.length / PLAN_V2.HARD_EVERY);
  const mineHard = sessions.flatMap((x, i) => (isHard(x) && x.editedByUser === true && active.includes(x) ? [i] : []));
  if (mineHard.length > 0 && hardTotal > hardMax && !warnings.some((w) => w.rule === "too_many_hard")) {
    const total = hardTotal === 1 ? "1 sesión exigente" : `${hardTotal} sesiones exigentes`;
    const recommended =
      hardMax === 0
        ? `con ${active.length === 1 ? "1 sesión" : `${active.length} sesiones`} en la semana, lo recomendado es que ninguna sea exigente`
        : `lo recomendado es como máximo ${hardMax === 1 ? "1" : hardMax}`;
    notices.push({
      rule: "extra_hard",
      level: "info",
      message: `Esta semana tendrías ${total}; ${recommended}. Es tu decisión: deja al menos un día entre ellas.`,
      sessionIndexes: mineHard,
    });
  }
  return result();
}

/** Arma lo que falta de la semana según la frecuencia (ADR 0017 §2). */
export function generatePlanV2(input: GeneratePlanV2Input): GeneratePlanV2Result {
  const { context: ctx, targetDays } = input;
  if (!Number.isInteger(targetDays) || targetDays < 1 || targetDays > 7 || !validContext(ctx)) return { sessions: [], shortBy: 0 };

  const weekEnd = addDays(ctx.weekStart, 7);
  const inWeek = (d: ISODate) => d >= ctx.weekStart && d < weekEnd;
  const existing = (input.existingSessions ?? []).filter((s) => inWeek(s.date));
  const trained = (input.trainedDates ?? []).filter((d) => isIsoDate(d) && inWeek(d));
  const covered = new Set([...existing.filter((s) => counts(s, ctx.fromDate)).map((s) => s.date), ...trained]);
  const needed = Math.max(0, targetDays - covered.size);

  const cap = Math.min(RULES.maxSessionMinutes, RULES.maxDailyMinutes);
  // Deportes válidos, sin repetir (se queda la primera aparición: es el orden de preferencia).
  const seen = new Set<SportId>();
  const validSports = input.sports
    .filter((s) => typeof s.sportId === "string" && s.sportId && Number.isFinite(s.typicalDurationMin) && Math.round(s.typicalDurationMin) >= 1)
    .filter((s) => !seen.has(s.sportId) && Boolean(seen.add(s.sportId)))
    .map((s) => ({ sportId: s.sportId, base: Math.min(cap, Math.round(s.typicalDurationMin)) }));

  const away = new Set(ctx.awayDates ?? []);
  const placeBound = new Set(ctx.placeBoundSports ?? []);
  const canDoHere = (sportId: SportId, d: ISODate) =>
    !placeBound.has(sportId) || !away.has(d) || (ctx.awayAllowedSports?.[d] ?? []).includes(sportId);

  // Plan B (ADR 0021): el fútbol solo va un día en que tu deporte preferido sin compañero también se puede hacer.
  const needsPlanB = (sportId: SportId) => PLAN_B_SPORTS.includes(sportId);
  const partner = new Set(input.partnerSports ?? []);
  const planBCandidates = validSports.map((s) => s.sportId).filter((sp) => !needsPlanB(sp) && !partner.has(sp));
  const typicalOf = new Map(validSports.map((s) => [s.sportId, s.base]));
  const hasTime = (sportId: SportId, d: ISODate) => hasTimeOn(ctx, sportId, typicalOf.get(sportId)!, d);
  const planBOn = (d: ISODate): SportId | null => planBCandidates.find((sp) => canDoHere(sp, d) && hasTime(sp, d)) ?? null;
  const canDo = (sportId: SportId, d: ISODate) => canDoHere(sportId, d) && hasTime(sportId, d) && (!needsPlanB(sportId) || planBOn(d) !== null);
  // Sin ningún plan B posible, el fútbol no entra a la rotación (ni como foco).
  const sports = validSports.filter((s) => !needsPlanB(s.sportId) || planBCandidates.length > 0);
  if (needed === 0 || sports.length === 0) return { sessions: [], shortBy: needed };

  const occupied = new Set([...existing.map((s) => s.date), ...trained]);
  const candidates = [...new Set(ctx.availableDates)]
    .filter((d) => isIsoDate(d) && inWeek(d) && d >= ctx.fromDate && !occupied.has(d) && sports.some((s) => canDo(s.sportId, d)))
    .sort();
  const capacity = 7 - PLAN_V2.MIN_REST_DAYS - covered.size;
  const k = Math.max(0, Math.min(needed, candidates.length, capacity));
  const shortBy = Math.max(0, targetDays - covered.size - k);
  if (k === 0) return { sessions: [], shortBy };

  // 1. Días: lo más separados posible de los ya ocupados.
  // Entre días parecidos, los que tienen espacio para tu deporte foco completo (sin foco, para alguno de los tuyos).
  const main = sports.filter((s) => s.sportId === input.focusSportId);
  const wholeOn = (d: ISODate) =>
    (main.length > 0 ? main : sports).some((s) => durationOn({ ...ctx, freeMinutes: undefined }, s.sportId, s.base, d) <= roomOn(ctx, d));
  const days = chooseSpreadDates(candidates, k, [...covered], wholeOn);

  // 2. Deportes (ADR 0017 y 0021): el foco se lleva la mayoría (con 2 sesiones, 1 y 1 para variar). Los demás turnos
  // van primero a los deportes que llevas ≥14 días sin hacer, luego a 1 día de fuerza si no hay en la semana, y luego
  // rotan: si no caben todos, primero los que más músculos descansados trabajan (ADR 0040); si caben, por preferencia.
  // Al final se reordena para repetir menos los mismos músculos en días seguidos, si hay cómo.
  const focus = sports.find((s) => s.sportId === input.focusSportId)?.sportId ?? null;
  const others = sports.filter((s) => s.sportId !== focus).map((s) => s.sportId);
  type SlotWhy = "focus" | "resume" | "strength" | "variety" | "rotation";
  type Slot = { sportId: SportId; why: SlotWhy; days?: number; muscles?: MuscleGroup[] };
  const pool = focus ? others : sports.map((s) => s.sportId);
  const daysSince = (sp: SportId): number | null => {
    const last = input.lastDoneBySport?.[sp];
    if (!last || !isIsoDate(last) || last > ctx.fromDate) return null;
    return Math.round((Date.parse(ctx.fromDate) - Date.parse(last)) / 864e5);
  };
  // No se retoma lo que ya tiene sesión esta semana, ni el fútbol (si siempre haces el plan B, no avanza su fecha).
  const inWeekSports = new Set(existing.filter((s) => counts(s, ctx.fromDate)).map((s) => s.sportId));
  const resume = pool
    .filter((sp) => !inWeekSports.has(sp) && !PLAN_B_SPORTS.includes(sp) && (daysSince(sp) ?? -1) >= PLAN_V2.RESUME_AFTER_DAYS)
    .sort((a, b) => daysSince(b)! - daysSince(a)! || pool.indexOf(a) - pool.indexOf(b));
  const strengthThisWeek = existing.some((s) => counts(s, ctx.fromDate) && STRENGTH_SPORTS.includes(s.sportId));
  const strength =
    (!focus || !STRENGTH_SPORTS.includes(focus)) && !strengthThisWeek && !resume.some((sp) => STRENGTH_SPORTS.includes(sp))
      ? pool.find((sp) => STRENGTH_SPORTS.includes(sp))
      : undefined;
  const queue: Slot[] = [
    ...resume.map((sp): Slot => ({ sportId: sp, why: "resume", days: daysSince(sp)! })),
    ...(strength ? [{ sportId: strength, why: "strength" as const }] : []),
  ];
  const focusCount = !focus ? 0 : others.length === 0 ? k : k === 2 ? 1 : k - Math.floor(k / 3);
  const otherCount = k - focusCount;
  const keptActive = existing.filter((s) => counts(s, ctx.fromDate));
  // De una sesión hecha manda tu registro: si hiciste el plan B, cuentan los músculos de lo que hiciste.
  const logRules = (s: PlannedSession) => s.status === "done" && ctx.musclesByDate?.[s.date] !== undefined;
  const rotating = pool.filter((sp) => !queue.some((x) => x.sportId === sp));
  const turns = Math.max(0, otherCount - queue.length);
  if (ctx.musclesByDate && turns > 0 && turns < rotating.length) {
    // Cada turno es para el deporte con mayor parte de sus músculos sin trabajar en 7 días ni en el resto de la semana.
    const since = addDays(ctx.fromDate, -MUSCLE_DAYS);
    const covered7 = new Set<MuscleGroup>([
      ...Object.entries(ctx.musclesByDate).flatMap(([d, groups]) => (d >= since && d <= ctx.fromDate ? groups : [])),
      ...[...keptActive.filter((s) => !logRules(s)).map((s) => s.sportId), ...(focus && focusCount > 0 ? [focus] : []), ...queue.map((x) => x.sportId)].flatMap(sportGroups),
    ]);
    const byPreference = rotating.slice(0, turns);
    const left = [...rotating];
    const restedOf = (sp: SportId) => sportGroups(sp).filter((g) => !covered7.has(g));
    const share = (sp: SportId) => restedOf(sp).length / Math.max(1, sportGroups(sp).length);
    for (let i = 0; i < turns; i++) {
      const pick = left.reduce((a, b) => (share(b) > share(a) ? b : a));
      const rested = restedOf(pick);
      queue.push({ sportId: pick, why: "rotation", ...(!byPreference.includes(pick) && rested.length > 0 ? { muscles: rested } : {}) });
      left.splice(left.indexOf(pick), 1);
      rested.forEach((g) => covered7.add(g));
    }
  } else queue.push(...rotating.map((sp): Slot => ({ sportId: sp, why: "rotation" })));
  const otherIdx = days.map((_, i) => i).filter((i) => (focus ? i % 3 === 2 : true)).slice(0, otherCount);
  for (let i = k - 1; otherIdx.length < otherCount && i >= 0; i--) if (!otherIdx.includes(i)) otherIdx.push(i);
  otherIdx.sort((a, b) => a - b);
  let qi = 0;
  const defaultSlots: Slot[] = days.map((_, i) => {
    if (!otherIdx.includes(i)) return { sportId: focus!, why: "focus" };
    const first = qi < queue.length;
    const s = queue[qi % queue.length]!;
    qi++;
    // Repeticiones del ciclo: ya no son "retomar" ni "fuerza", solo rotación.
    const why: SlotWhy = !first ? "rotation" : s.why === "rotation" && focus && k === 2 ? "variety" : s.why;
    return { ...s, why };
  });

  // Intensidad (ADR 0017): como máximo floor(n/3) exigentes en la semana, nunca en días seguidos, solo en días del
  // foco; suave el día después de una exigente. Y la sesión larga: la última sesión base del foco, si su tope
  // supera tu duración típica. Es una función del orden de deportes para que reordenar no empeore esto.
  const isHard = (s: PlannedSession) => effectiveIntensity(s, ctx) === "hard";
  const noHard = new Set(ctx.noHardDates ?? []);
  const prevHard = prevHardOf(ctx);
  const light = new Set(ctx.lightDates ?? []);
  const baseOf = new Map(sports.map((s) => [s.sportId, s.base]));
  const longDurOf = (() => {
    if (!focus || input.starting || FIXED_DURATION_SPORTS.includes(focus)) return null;
    const focusCap = spikeCap(ctx.recentMaxMin?.[focus], focus);
    if (!Number.isFinite(focusCap)) return null;
    const base = baseOf.get(focus)!;
    const longDur = roundDown(Math.min(focusCap, RULES.maxDailyMinutes, Math.floor(base * PLAN_V2.LONG_MAX_FACTOR)));
    return longDur > base ? longDur : null;
  })();
  // La larga cabe en el hueco del día y nunca va antes de un examen.
  const longOn = (d: ISODate): number => {
    if (longDurOf === null || light.has(d)) return 0;
    const long = roundDown(Math.min(longDurOf, roomOn(ctx, d)));
    return long > baseOf.get(focus!)! ? long : 0;
  };
  const intensityPlan = (order: SportId[]) => {
    let hardAllowed = input.starting ? 0 : Math.floor((keptActive.length + k) / PLAN_V2.HARD_EVERY) - keptActive.filter(isHard).length;
    const hardSet = new Set([...keptActive.filter(isHard).map((s) => s.date), ...loggedHardDates(ctx)]);
    if (prevHard) hardSet.add(prevHard);
    const intensity: Intensity[] = days.map(() => (input.starting ? "easy" : "moderate"));
    const purpose: Purpose[] = days.map(() => "base");
    let hard = 0;
    days.forEach((d, i) => {
      if (hardAllowed <= 0) return;
      if (focus && order[i] !== focus) return;
      if (noHard.has(d) || light.has(d) || hardSet.has(addDays(d, -1)) || hardSet.has(addDays(d, 1))) return;
      intensity[i] = "hard";
      purpose[i] = "quality";
      hardSet.add(d);
      hardAllowed--;
      hard++;
    });
    days.forEach((d, i) => {
      if (intensity[i] !== "hard" && hardSet.has(addDays(d, -1))) {
        intensity[i] = "easy";
        purpose[i] = "recovery";
      }
    });
    // Un partido no se acorta antes de un examen: baja la intensidad.
    days.forEach((d, i) => {
      if (light.has(d) && FIXED_DURATION_SPORTS.includes(order[i]!)) intensity[i] = "easy";
    });
    // El día con más espacio para la larga; en empate, el último.
    const longIdx = days
      .map((_, i) => i)
      .filter((i) => order[i] === focus && purpose[i] === "base" && longOn(days[i]!) > 0)
      .sort((a, b) => longOn(days[a]!) - longOn(days[b]!) || a - b)
      .at(-1);
    return { intensity, purpose, hard, longIdx };
  };

  // Músculos (ADR 0040): entre los órdenes posibles (lugar y plan B), el que menos repite grupos principales en días
  // seguidos. De lo ya hecho valen tus registros; de lo planificado, lo que carga cada deporte.
  const knownGroups = new Map(Object.entries(ctx.musclesByDate ?? {}));
  for (const s of keptActive) {
    if (logRules(s)) continue;
    knownGroups.set(s.date, [...new Set([...(knownGroups.get(s.date) ?? []), ...sportGroups(s.sportId)])]);
  }
  const adjacencies = (order: Slot[]) => {
    const byDate = new Map(knownGroups);
    days.forEach((d, i) => byDate.set(d, sportGroups(order[i]!.sportId)));
    let n = 0;
    for (const [d, groups] of byDate) n += overlapOf(groups, byDate.get(addDays(d, 1)) ?? []);
    return n;
  };
  let slots = defaultSlots;
  const moved = days.map(() => false);
  if (days.every((d, i) => canDo(defaultSlots[i]!.sportId, d))) {
    let best = { order: defaultSlots, adj: adjacencies(defaultSlots), changed: 0 };
    const start = best.adj;
    // Reordenar nunca empeora el entrenamiento: no quita exigentes ni la sesión larga del orden por defecto.
    const ref = intensityPlan(defaultSlots.map((x) => x.sportId));
    const keepsTraining = (order: Slot[]) => {
      const p = intensityPlan(order.map((x) => x.sportId));
      return p.hard >= ref.hard && (ref.longIdx === undefined || p.longIdx !== undefined);
    };
    const seenOrders = new Set<string>();
    const permute = (rest: Slot[], acc: Slot[]) => {
      if (rest.length === 0) {
        const key = acc.map((s) => s.sportId).join("|");
        if (seenOrders.has(key)) return;
        seenOrders.add(key);
        const adj = adjacencies(acc);
        const changed = acc.filter((s, i) => s.sportId !== defaultSlots[i]!.sportId).length;
        const better = adj < best.adj || (adj === best.adj && adj < start && changed < best.changed);
        if (better && keepsTraining(acc)) best = { order: [...acc], adj, changed };
        return;
      }
      const i = acc.length;
      rest.forEach((s, j) => {
        if (!canDo(s.sportId, days[i]!)) return;
        permute([...rest.slice(0, j), ...rest.slice(j + 1)], [...acc, s]);
      });
    };
    permute(defaultSlots, []);
    if (best.adj < start) {
      slots = best.order;
      slots.forEach((s, i) => (moved[i] = s.sportId !== defaultSlots[i]!.sportId));
    }
  }
  const mix: SportId[] = slots.map((s) => s.sportId);
  let assigned: SportId[];
  if (days.every((d, i) => canDo(mix[i]!, d))) {
    assigned = mix;
  } else {
    const can = (sp: SportId, d: ISODate) => canDo(sp, d);
    let turns: SportId[] = mix;
    let match = matchDays(turns, days, can);
    if (match.length < days.length) {
      // No todos los turnos tienen día: primero los de tus otros deportes (así no se pierde el de fuerza), después el foco.
      turns = [...mix.filter((sp) => sp !== focus), ...mix.filter((sp) => sp === focus)];
      match = matchDays(turns, days, can);
    }
    const turnOf = new Map(match.map((m) => [m.date, turns[m.pick]!]));
    const preference = [focus, ...sports.map((s) => s.sportId)].filter((x): x is SportId => Boolean(x));
    assigned = days.map((d) => turnOf.get(d) ?? preference.find((sp) => canDo(sp, d))!);
  }

  // 3–4. Intensidad y duración (sesión larga del foco), con la función de arriba sobre el orden final.
  const { intensity, purpose, longIdx } = intensityPlan(assigned);
  const duration = days.map((d, i) => durationOn(ctx, assigned[i]!, baseOf.get(assigned[i]!)!, d));
  if (longIdx !== undefined) {
    duration[longIdx] = longOn(days[longIdx]!);
    purpose[longIdx] = "long";
  }
  // Si el tope deja crecer, pero menos de 5 min, el redondeo quita la larga y el plan no subiría nunca: la última sesión
  // base del foco dice hasta dónde puedes llegar (ADR 0026).
  const stretch = (() => {
    const recent = focus ? ctx.recentMaxMin?.[focus] : undefined;
    if (!focus || input.starting || FIXED_DURATION_SPORTS.includes(focus) || longDurOf !== null || recent === undefined) return null;
    const base = baseOf.get(focus)!;
    const cap = spikeCap(recent, focus);
    const maxMin = Math.min(cap, RULES.maxDailyMinutes, Math.floor(base * PLAN_V2.LONG_MAX_FACTOR));
    if (maxMin <= base || maxMin <= recent) return null;
    // Tampoco se invita a alargar antes de un examen ni más allá del hueco del día.
    const canReach = (d: ISODate) => !light.has(d) && maxMin <= roomOn(ctx, d);
    const idx = days.map((_, i) => i).filter((i) => assigned[i] === focus && purpose[i] === "base" && canReach(days[i]!)).at(-1);
    return idx === undefined ? null : { idx, recentMaxMin: recent, maxMin };
  })();

  // Plan B del fútbol: tu deporte preferido sin compañero que se pueda ese día, con su duración (sin "larga").
  const altOf = (i: number): { sportId: SportId; durationMin: number } | null => {
    if (!needsPlanB(assigned[i]!)) return null;
    const sp = planBOn(days[i]!)!;
    return { sportId: sp, durationMin: durationOn(ctx, sp, baseOf.get(sp)!, days[i]!) };
  };

  // 5. Razones (ADR 0021): solo lo que se decidió arriba, en orden día → deporte → intensidad → duración.
  const reasonsOf = (i: number): PlanReason[] => {
    const sportId = assigned[i]!;
    const d = days[i]!;
    const others = [...covered, ...days.filter((_, j) => j !== i)];
    const glued = others.some((o) => o === addDays(d, -1) || o === addDays(d, 1));
    const out: PlanReason[] = [{ code: glued ? "available" : "spread" }];
    const slot = slots[i]!;
    if (!canDoHere(mix[i]!, d)) out.push({ code: "place", sportId });
    else if (!hasTime(mix[i]!, d)) out.push({ code: "no_time", sportId });
    else if (!canDo(mix[i]!, d)) out.push({ code: "no_plan_b", sportId });
    else if (sportId !== mix[i] && sportId !== focus) {
      // Se reacomodó por otro día: solo se dice "estás fuera" si fue por eso.
      const away = days.some((x, j) => !canDoHere(mix[j]!, x));
      out.push(away ? { code: "place_shift", sportId } : { code: "rotation", sportId });
    }
    else if (sports.length === 1) out.push({ code: "only_sport", sportId });
    else if (sportId !== mix[i] || slot.why === "focus") out.push(focus && sportId === focus ? { code: "focus", sportId } : { code: "rotation", sportId });
    else if (slot.why === "resume") out.push({ code: "resume", sportId, days: slot.days! });
    else out.push({ code: slot.why, sportId });
    if (slot.muscles && sportId === slot.sportId) out.push({ code: "muscles", sportId, groups: slot.muscles });
    const alt = altOf(i);
    if (alt) out.push({ code: "plan_b", sportId: alt.sportId });
    if (moved[i]) out.push({ code: "zone" });
    if (purpose[i] === "quality") out.push({ code: "hard" });
    else if (purpose[i] === "recovery") out.push({ code: "recovery" });
    else if (input.starting) out.push({ code: "starting" });
    else if (intensity[i] === "moderate") out.push({ code: "moderate" });
    if (light.has(d)) out.push({ code: "exam_week" });
    const typical = baseOf.get(sportId)!;
    // ¿La acortó el hueco del día? Se compara con lo que duraría ese mismo día sin ese límite.
    const free = roomOn(ctx, d);
    const cut = purpose[i] !== "long" && duration[i]! < durationOn({ ...ctx, freeMinutes: undefined }, sportId, typical, d);
    if (purpose[i] === "long") out.push({ code: "long", typicalMin: typical, durationMin: duration[i]! });
    else if (cut) out.push({ code: "fits", freeMin: free });
    else if (!light.has(d) && duration[i]! < typical) {
      const recentMaxMin = ctx.recentMaxMin![sportId]!;
      // Si el hueco del día es menor que el tope, la explicación no puede invitar a pasarlo.
      out.push({ code: "capped", recentMaxMin, durationMin: duration[i]!, ...(free < spikeCap(recentMaxMin, sportId) ? { roomMin: free } : {}) });
    }
    if (stretch?.idx === i) out.push({ code: "stretch", recentMaxMin: stretch.recentMaxMin, maxMin: stretch.maxMin });
    return out;
  };

  const sessions: PlannedSession[] = days.map((date, i) => ({
    date,
    sportId: assigned[i]!,
    durationMin: duration[i]!,
    intensity: intensity[i]!,
    status: "pending",
    purpose: purpose[i]!,
    reasons: reasonsOf(i),
    ...(() => {
      const alt = altOf(i);
      return alt ? { alt } : {};
    })(),
  }));
  return { sessions, shortBy };
}

/**
 * Elige `k` fechas maximizando la distancia mínima a los días ya ocupados; en empate, la más temprana. Un día donde la
 * sesión no cabe entera (`wholeOn`) solo gana si queda al menos 2 días más separado (ADR 0038).
 */
function chooseSpreadDates(candidates: ISODate[], k: number, taken: ISODate[], wholeOn: (d: ISODate) => boolean): ISODate[] {
  const chosen: ISODate[] = [];
  const pos = (d: ISODate) => weekdayOf(d);
  for (let i = 0; i < k; i++) {
    const others = [...taken, ...chosen].map(pos);
    let best: ISODate | undefined;
    let bestScore = -Infinity;
    for (const d of candidates) {
      if (chosen.includes(d)) continue;
      const gap = others.length === 0 ? 7 : Math.min(...others.map((o) => Math.abs(o - pos(d))));
      const score = gap * 10 - pos(d) * 0.01 - (wholeOn(d) ? 0 : 15);
      if (score > bestScore) {
        bestScore = score;
        best = d;
      }
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen.sort();
}

/** Emparejamiento sesiones ↔ días (Kuhn): la mayor cantidad posible; las primeras de `picks` tienen prioridad. */
function matchDays<P>(picks: P[], days: ISODate[], can: (p: P, d: ISODate) => boolean): { pick: number; date: ISODate }[] {
  const owner = new Map<ISODate, number>();
  const tryAssign = (i: number, seen: Set<ISODate>): boolean => {
    for (const d of days) {
      if (seen.has(d) || !can(picks[i]!, d)) continue;
      seen.add(d);
      const other = owner.get(d);
      if (other === undefined || tryAssign(other, seen)) {
        owner.set(d, i);
        return true;
      }
    }
    return false;
  };
  for (let i = 0; i < picks.length; i++) tryAssign(i, new Set());
  return [...owner.entries()].map(([date, pick]) => ({ pick, date }));
}

/**
 * Plan B de un deporte que lo necesita (fútbol) para un día, con las mismas reglas del motor (ADR 0021): tu deporte
 * de mayor preferencia sin compañero que se pueda ese día, con su duración típica bajo el tope de 30 días.
 * null si el deporte no necesita plan B o no hay ninguno posible ese día. Sirve para recalcularlo al mover una sesión.
 */
export function planBFor(
  sportId: SportId,
  date: ISODate,
  input: Pick<GeneratePlanV2Input, "sports" | "partnerSports"> & { context: Pick<PlanContextV2, "awayDates" | "placeBoundSports" | "awayAllowedSports"> & DayLimits },
): { sportId: SportId; durationMin: number } | null {
  if (!PLAN_B_SPORTS.includes(sportId)) return null;
  const ctx = input.context;
  const cap = Math.min(RULES.maxSessionMinutes, RULES.maxDailyMinutes);
  const partner = new Set(input.partnerSports ?? []);
  const away = new Set(ctx.awayDates ?? []);
  const placeBound = new Set(ctx.placeBoundSports ?? []);
  const canDoHere = (sp: SportId) => !placeBound.has(sp) || !away.has(date) || (ctx.awayAllowedSports?.[date] ?? []).includes(sp);
  const seen = new Set<SportId>();
  for (const s of input.sports) {
    if (typeof s.sportId !== "string" || !s.sportId || !Number.isFinite(s.typicalDurationMin) || Math.round(s.typicalDurationMin) < 1) continue;
    if (seen.has(s.sportId)) continue;
    seen.add(s.sportId);
    if (PLAN_B_SPORTS.includes(s.sportId) || partner.has(s.sportId) || !canDoHere(s.sportId)) continue;
    const base = Math.min(cap, Math.round(s.typicalDurationMin));
    if (!hasTimeOn(ctx, s.sportId, base, date)) continue;
    return { sportId: s.sportId, durationMin: durationOn(ctx, s.sportId, base, date) };
  }
  return null;
}
