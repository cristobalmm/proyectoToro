import type { DayAdjustment } from "./day-adjust";
import { metricSlides, type MetricSlide } from "./metric-slides";
import { canStretchSession, whyLines } from "./reason-text";
import { sessionTitleOf } from "./session-title";
import { cardAchievementsView } from "../achievements-text";
import { stepLines, type NextPiece } from "../bull-text";
import { gymCardView } from "./gym-card-text";
import { cardView, type CardView } from "./post-session-text";
import { guideView, type GuideView } from "./guide-text";
import { recapView, type RecapView } from "./recap-text";
import {
  cleanRouteName,
  routeKey,
  type BullSteps,
  type BusyBlock,
  windowFor,
  addDays,
  consistencyBase,
  firstWeekTargetDays,
  weekStartOf,
  consistencyStreak,
  MAX_STREAK_WEEKS,
  consistencyOutlook,
  liveConsistency,
  validTargetDays,
  type ConsistencyBase,
  type LiveConsistency,
  datesOfWeek,
  dominantSport,
  postSessionCard,
  weekMinutes,
  exerciseSuggestions,
  gymSessionFact,
  gymWeekCounts,
  gymWeekVolume,
  type GymRow,
  type GymSession,
  type Milestone,
  type PersonalRecord,
  type PlannedSession,
  type SessionLog,
  sportWeekComparison,
  swimPerformance,
  sportIntensitySummary,
  runPerformance,
  hikePerformance,
  weekConsistency,
  weekEffort,
  weekStep,
  exerciseId,
  muscleHistory,
  recapWeekStart,
  unmarkedSessions,
  sessionGuide,
  guidableGroups,
  weekRecap,
  type GymExerciseId,
} from "@coach/core";
import { themeFor, type SportTheme } from "@/lib/sport-theme";
import { clockEs, weekdayNameEs } from "./dates";

/** `unmarked`: ese día ya pasó y no dijiste si hiciste la sesión. No es una falta (ADR 0035). */
export type DayStatus = "done" | "missed" | "unmarked" | "planned" | "rest";
export type DayView = {
  date: string;
  letter: string;
  status: DayStatus;
  isToday: boolean;
  /** Se puede ajustar (hoy o después, dentro de la semana). */
  editable: boolean;
  /** Ajuste del usuario para ese día, si hay. */
  adjustment?: DayAdjustment;
  /** Si ese día tiene un ajuste derivado de otro (la víspera de "Carga normal"), el día de origen. */
  derivedFrom?: string;
};
export type LoggedDetails = {
  /** Deporte registrado (fútbol con plan B: puede ser el plan B). Sin él, el de la sesión. */
  sportId?: string;
  durationMin: number;
  distanceM?: number | null;
  /** Desnivel de subida (m), solo trekking. */
  elevationM?: number | null;
  /** Nombre del cerro o ruta, solo trekking (ADR 0020). */
  routeName?: string | null;
  intensity?: PlannedSession["intensity"] | null;
  /** Ejercicios anotados, solo gimnasio (ADR 0019, paso 5). */
  exercises?: GymRow[];
  /** No se pudieron leer los ejercicios: la hoja no deja tocarlos (guardar podría borrarlos). */
  exercisesUnavailable?: boolean;
};

export type SessionView = {
  id: string;
  date: string;
  /** La editaste tú (ADR 0018): el motor la conserva. */
  editedByUser: boolean;
  /** "¿Por qué esta sesión?" (ADR 0021): líneas listas para mostrar, honestas también cuando no hay razones. */
  why: string[];
  /** "Te cabe entre las 18:00 y las 22:00." (ADR 0038): el primer hueco libre donde cabe. null si ya pasó o no se sabe. */
  slot: string | null;
  /** Plan B (fútbol, ADR 0021): si no se arma el partido, esto cuenta igual. */
  alt?: { sportId: string; sportName: string; durationMin: number };
  /** Deporte que hiciste (el registrado); si no está hecha, el de la sesión. */
  doneSportId: string;
  /** Línea del plan B ("Plan B: trote, 40 min" o "Hiciste el plan B"), o null. */
  planBLine: string | null;
  sportId: string;
  sportName: string;
  title: string;
  durationMin: number;
  /** Lo que se registró al marcarla hecha (tiempo real, distancia, intensidad). */
  logged?: LoggedDetails;
  intensity: PlannedSession["intensity"];
  status: PlannedSession["status"];
  /** Qué hacer (ADR 0039): solo en las pendientes de hoy, porque depende de lo que trabajaste estos días. */
  guide?: GuideView;
};
export type TodayModel = {
  /** Plan vigente que se dibujó: toda edición va atada a él (ADR 0018). */
  planId: string | null;
  weekStart: string;
  today: string;
  /** Sesiones de cada día de la semana (para editarlas al tocar el día). */
  sessionsByDay: Record<string, SessionView[]>;
  /** Tus deportes (para editar o agregar sesiones). */
  userSports: { id: string; name: string }[];
  /** Meta de días de esta semana (perfil + ajuste de la semana). */
  weekTargetDays: number;
  /** Tarjeta de cada sesión hecha de la semana (id → textos). Se calcula en el servidor: el peso no llega al navegador. */
  cards: Record<string, CardView>;
  /** La pieza del toro más cerca de subir (ADR 0030). null: ninguna empezada, o el historial no se pudo leer entero. */
  nextPiece: NextPiece | null;
  /** Nombres de cerros que ya usaste (el más reciente primero), para sugerirlos al registrar un trekking. */
  routeSuggestions: string[];
  /** Ejercicios para escribir en el gimnasio: los tuyos (más recientes primero) y después la lista común. */
  gymSuggestions: string[];
  /** Hay formulario de ejercicios (la base ya tiene la tabla). */
  gymEnabled: boolean;
  theme: SportTheme;
  minutes: number;
  days: DayView[];
  /** Sesiones pendientes de días posteriores a hoy (para la proyección honesta). */
  futurePending: { count: number; minutes: number };
  hasPlan: boolean;
  /** Recién empieza (ADR 0045): una sesión que agrega parte en suave. */
  starting: boolean;
  todaySessions: SessionView[];
  /** Las tres métricas del carrusel (ADR 0016). */
  slides: MetricSlide[];
  /** Meta rebajada porque partiste a mitad de esta semana (ADR 0029). null si no aplica o si ya la cambiaste tú. */
  firstWeek: { from: number; to: number } | null;
  /** Armaste tu semana en esta y no tiene sesiones ni registros (ni la ajustaste tú): el lunes en que parte tu plan (ADR 0044). */
  startsOn: string | null;
  /** Base de la constancia para recalcularla en pantalla (registro optimista); las reglas están en el core. */
  consistency: ConsistencyBase & {
    /** Días posteriores a hoy con sesiones planificadas pendientes. */
    futureDays: number;
    /** Hoy hay un registro válido que no es de una sesión planificada de hoy (p. ej. del chat). */
    todayOutsidePlan: boolean;
  };
  /** Hoy es domingo: la semana termina hoy (los textos pueden hablar en pasado). */
  isLastDay: boolean;
  next: { when: string; title: string } | null;
  /** Cierre de la semana (ADR 0039): domingo, o lunes y martes sobre la anterior. null si no toca o no hay registros. */
  recap: RecapView | null;
  /** null: no había plan esa semana (o no se pudo leer). */
  previousWeek: PreviousWeek | null;
};
/** Lo que las hojas de un día o una sesión necesitan de su semana. */
export type WeekPart = Pick<TodayModel, "planId" | "weekStart" | "days" | "sessionsByDay" | "weekTargetDays" | "cards">;
/** La semana anterior: ya terminó, pero todavía se puede registrar o corregir (ADR 0035). */
export type PreviousWeek = WeekPart & {
  /** "La semana pasada quedó en 3 de 4 días." */
  summary: string;
};
export type PlanSessionRow = PlannedSession & { id: string };

const LETTERS = ["L", "M", "M", "J", "V", "S", "D"];

/**
 * Convierte plan + registros en lo que muestra la pantalla Hoy.
 * Los textos honestos salen de consistencyOutlook (core): nunca se inventa progreso.
 */
export function buildTodayModel(input: {
  weekStart: string;
  today: string;
  sessions: PlanSessionRow[];
  logs: SessionLog[];
  sportNames: Record<string, string>;
  adjustments?: Record<string, DayAdjustment>;
  derivedFrom?: Record<string, string>;
  /** Registro por toque de cada sesión planificada (id de sesión → detalles). */
  loggedBySession?: Record<string, LoggedDetails>;
  /** Nombres de ejercicios anotados, en orden (fecha, registro, posición), para sugerirlos. */
  gymNames?: { date: string; exercise: string }[];
  /** Sesiones de gimnasio con ejercicios (historial, más recientes; `sessionId` si es de una sesión del plan). */
  gymHistory?: (GymSession & { sessionId: string | null; tap?: boolean })[];
  /** Lo que logró cada sesión hecha (id de sesión del plan → hitos y récords; ADR 0022). */
  logAchievements?: Record<string, { milestones: Milestone[]; records: PersonalRecord[]; bull?: BullSteps }>;
  /** La próxima pieza del toro (ADR 0030). */
  nextPiece?: NextPiece | null;
  /** false si el historial se cortó: la tarjeta no afirma récords. */
  gymHistoryComplete?: boolean;
  /** No se pudieron leer los ejercicios: no se afirma nada sobre los músculos de la semana. */
  gymHistoryFailed?: boolean;
  /** No se pudo leer el plan de la semana pasada (distinto de no haber tenido plan). */
  previousWeekFailed?: boolean;
  /** false si falta la migración 0021: la hoja no muestra el formulario de ejercicios. */
  gymEnabled?: boolean;
  /** Historial de registros (hasta ~1 año) para la racha y las comparaciones. Sin él se usan los de la semana. */
  history?: SessionLog[];
  /** Recién empieza (ADR 0045): guía con menos ejercicios y cómo se hacen. */
  starting?: boolean;
  /** Días meta por semana (constancia). */
  targetDays?: number;
  /** Meta que regía la semana pasada, si la cambiaste después (progresión aceptada). Solo para su cierre. */
  lastWeekTarget?: number;
  /** Hoy hay un registro válido fuera de las sesiones planificadas de hoy. */
  todayOutsidePlan?: boolean;
  /** Plan vigente (para editar). */
  planId?: string | null;
  /** Tus deportes, en tu orden de preferencia. */
  userSports?: string[];
  /** Meta de días de cada semana que tiene una propia (lunes → días; ADR 0018 §4). La de esta semana incluida. */
  weekTargets?: Partial<Record<string, number>>;
  /** Día en que armaste tu semana por primera vez (ADR 0029). */
  startedOn?: string | null;
  /** Días de tu plan fijo (0 = lunes): cuentan en la meta de la primera semana (ADR 0047). */
  fixedWeekdays?: number[];
  /** Último peso registrado (kg), para la energía estimada de las tarjetas. Nunca sale del servidor. */
  weightKg?: number | null;
  /** Tus trekkings con nombre, para comparar el mismo cerro y sugerir nombres. */
  routeLogs?: SessionLog[];
  previousWeek?: PreviousWeek | null;
  /** Huecos libres de cada día (tus franjas menos tu calendario) y la hora actual, en minutos (ADR 0038). */
  freeTime?: { windows: Record<string, BusyBlock[]>; nowMin: number } | null;
}): TodayModel {
  const { weekStart, today, sessions, logs, sportNames } = input;
  const adjustments = input.adjustments ?? {};
  const minutes = weekMinutes(logs, weekStart, today);
  const name = (id: string) => sportNames[id] ?? id;

  const days: DayView[] = datesOfWeek(weekStart).map((date, i) => {
    const daySessions = sessions.filter((s) => s.date === date);
    let status: DayStatus = "rest";
    if (daySessions.some((s) => s.status === "done")) status = "done";
    else if (daySessions.some((s) => s.status === "pending" && s.date < today)) status = "unmarked";
    else if (daySessions.some((s) => s.status === "skipped")) status = "missed";
    else if (daySessions.some((s) => s.status === "pending")) status = "planned";
    return { date, letter: LETTERS[i]!, status, isToday: date === today, editable: date >= today, adjustment: adjustments[date], derivedFrom: input.derivedFrom?.[date] };
  });

  // Tema: el deporte con más minutos registrados; sin registros, el con más minutos planificados.
  const plannedAsLogs: SessionLog[] = sessions.map((s) => ({ date: s.date, sportId: s.sportId, durationMin: s.durationMin, source: "manual" }));
  const theme = themeFor(dominantSport(logs, weekStart) ?? dominantSport(plannedAsLogs, weekStart));

  const future = sessions.filter((s) => s.status === "pending" && s.date > today);
  const futurePending = { count: future.length, minutes: future.reduce((s, x) => s + x.durationMin, 0) };

  const view = (s: PlanSessionRow): SessionView => {
    const logged = s.status === "done" ? input.loggedBySession?.[s.id] : undefined;
    const alt = s.alt ? { sportId: s.alt.sportId, sportName: name(s.alt.sportId), durationMin: s.alt.durationMin } : undefined;
    const t = sessionTitleOf({ sportId: s.sportId, sportName: name(s.sportId), durationMin: s.durationMin, status: s.status, alt, logged });
    return viewOf(s, { doneSportId: t.doneSportId, alt, title: t.title, planBLine: t.planBLine, logged });
  };
  const slotOf = (s: PlanSessionRow): string | null => {
    if (s.status !== "pending" || s.date < today || !input.freeTime) return null;
    const from = s.date === today ? input.freeTime.nowMin : 0;
    const w = windowFor(input.freeTime.windows[s.date] ?? [], s.durationMin, from);
    // Hoy, con el hueco ya empezado, "entre las 18:07 y…" sería ruido: basta con hasta cuándo.
    if (!w) return null;
    return from > 0 && w.startMin === from ? `Te cabe de aquí a las ${clockEs(w.endMin)}.` : `Te cabe entre las ${clockEs(w.startMin)} y las ${clockEs(w.endMin)}.`;
  };
  const viewOf = (
    s: PlanSessionRow,
    x: { doneSportId: string; alt: SessionView["alt"]; title: string; planBLine: string | null; logged: LoggedDetails | undefined },
  ): SessionView => ({
    id: s.id,
    date: s.date,
    editedByUser: s.editedByUser === true,
    why: whyLines(s.reasons, s.editedByUser === true, name, canStretchSession(s, today), s.sportId),
    slot: slotOf(s),
    ...(x.alt ? { alt: x.alt } : {}),
    doneSportId: x.doneSportId,
    planBLine: x.planBLine,
    sportId: s.sportId,
    sportName: name(s.sportId),
    title: x.title,
    durationMin: s.durationMin,
    intensity: s.intensity,
    status: s.status,
    logged: x.logged,
  });
  // "moved" es un estado heredado de v1: no se muestra ni se edita.
  const visible = sessions.filter((s) => s.status === "pending" || s.status === "done" || s.status === "skipped");
  // Qué hacer hoy: depende de lo trabajado en los 7 días anteriores (y hoy, si ya registraste algo).
  const gymHistory = input.gymHistory ?? [];
  const muscles = muscleHistory(input.history ?? logs, gymHistory, addDays(today, -7), today);
  const lastKg: Partial<Record<GymExerciseId, number>> = {};
  const known = new Set<GymExerciseId>();
  for (const g of [...gymHistory].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const best = new Map<GymExerciseId, number>();
    for (const r of g.rows) {
      const id = exerciseId(r.exercise);
      if (!id) continue;
      known.add(id);
      if (r.kg) best.set(id, Math.max(best.get(id) ?? 0, r.kg));
    }
    best.forEach((kg, id) => (lastKg[id] = kg));
  }
  const swimPace = swimPerformance(input.history ?? logs, weekStart, today)?.recentSecPer100m ?? null;
  const withGuide = (s: SessionView): SessionView => {
    if (s.status !== "pending") return s;
    const g = sessionGuide({
      sportId: s.sportId,
      date: today,
      durationMin: s.durationMin,
      intensity: s.intensity,
      swimSecPer100m: swimPace,
      lastMain: muscles.lastMain,
      knownExercises: [...known],
      starting: input.starting,
    });
    return g ? { ...s, guide: guideView(g, s.sportId, { lastKg, historyFailed: input.gymHistoryFailed === true, starting: input.starting }) } : s;
  };
  const todaySessions = visible.filter((s) => s.date === today).map(view).map(withGuide);
  const sessionsByDay = Object.fromEntries(datesOfWeek(weekStart).map((d) => [d, visible.filter((s) => s.date === d).map(view)]));

  const nextSession = sessions.find((s) => s.status === "pending" && s.date > today);
  const next = nextSession
    ? {
        when: weekdayNameEs(nextSession.date),
        title: `${name(nextSession.sportId)}, ${nextSession.durationMin} min${
          nextSession.alt ? ` (o ${name(nextSession.alt.sportId).toLocaleLowerCase("es-CL")}, ${nextSession.alt.durationMin} min)` : ""
        }`,
      }
    : null;

  const history = input.history ?? logs;
  const targetDays = input.targetDays ?? 3;
  const weekTargets = input.weekTargets;
  const weekTargetDays = weekTargets?.[weekStart] ?? targetDays;
  const slides = metricSlides({
    theme,
    consistency: weekConsistency(history, weekStart, today, weekTargetDays),
    streak: consistencyStreak(history, today, targetDays, MAX_STREAK_WEEKS, weekTargets),
    effort: weekEffort(history, weekStart, today),
    swim: swimPerformance(history, weekStart, today),
    swimMeters: sportWeekComparison(history, "swimming", "meters", weekStart, today),
    run: runPerformance(history, weekStart, today),
    runMeters: sportWeekComparison(history, "running", "meters", weekStart, today),
    hike: hikePerformance(history, weekStart, today),
    hikeElevation: sportWeekComparison(history, "hiking", "elevation", weekStart, today),
    sportName: name(theme),
    minutes: sportIntensitySummary(history, theme, weekStart, today),
    minutesCmp: sportWeekComparison(history, theme, "minutes", weekStart, today),
    // Gimnasio (paso 5b): volumen de la semana y cuántas sesiones de la semana no tienen ejercicios con kg.
    // Si la lectura del historial falla, gymHistory llega vacío y la lámina sigue en minutos (no inventa un 0).
    gym: {
      volume: gymWeekVolume(input.gymHistory ?? [], weekStart, today, {
        historyComplete: input.gymHistoryComplete ?? input.gymHistory !== undefined,
      }),
      counts: gymWeekCounts(
        history,
        (input.gymHistory ?? []).map((h) => ({ date: h.date, rows: h.rows, tap: h.tap ?? h.sessionId !== null })),
        weekStart,
        today,
      ),
    },
  });

  // Tarjeta de cada sesión hecha (fase 3a-6): con lo que registraste (tiempo, distancia, intensidad) o lo planificado.
  const cards = Object.fromEntries(
    visible
      .filter((s) => s.status === "done")
      .map((s) => {
        const logged = input.loggedBySession?.[s.id];
        const doneSport = logged?.sportId ?? s.sportId;
        const card = postSessionCard({
          session: {
            date: s.date,
            sportId: doneSport,
            durationMin: logged?.durationMin ?? s.durationMin,
            ...(logged?.distanceM ? { distanceM: logged.distanceM } : {}),
            ...(logged?.elevationM != null ? { elevationGainM: logged.elevationM } : {}),
            ...(logged?.routeName ? { routeName: logged.routeName } : {}),
            // Solo la intensidad registrada: si no hay, la tarjeta dice que usó "moderada" (no la planificada).
            ...(logged?.intensity ? { intensity: logged.intensity } : {}),
          },
          history,
          weightKg: input.weightKg ?? null,
          routeLogs: input.routeLogs ?? [],
        });
        const highlight = input.logAchievements?.[s.id];
        const ach = highlight ? cardAchievementsView(highlight) : null;
        const week = weekStep(history, s.date, today, targetDays, weekTargets);
        const view = { ...cardView(card, name(doneSport)), ...(week ? { week } : {}), ...(ach ? { achievements: { ...ach, ...(highlight?.bull ? { bull: { ...highlight.bull, lines: stepLines(highlight.bull) } } : {}) } } : {}) };
        // Gimnasio con ejercicios (ADR 0019, paso 5b): volumen, mejores pesos y qué trabajaste (solo con fuente).
        const rows = doneSport === "gym" ? (logged?.exercises ?? []) : [];
        if (rows.length > 0) {
          const own = (input.gymHistory ?? []).find((h) => h.sessionId === s.id);
          // Fecha del registro (la del historial), no la del plan; sin historial cargado no se afirman récords.
          const fact = gymSessionFact({ logId: own?.logId ?? `session:${s.id}`, date: own?.date ?? s.date, rows }, input.gymHistory ?? [], {
            historyComplete: input.gymHistoryComplete ?? input.gymHistory !== undefined,
          });
          const gym = gymCardView(fact, new Set(rows.map((r) => routeKey(r.exercise))).size);
          return [s.id, { ...view, gym, worked: gym.worked ?? view.worked }];
        }
        return [s.id, view];
      }),
  );

  const consistency = {
    ...consistencyBase(history, weekStart, today, targetDays, weekTargets),
    futureDays: new Set(future.map((s) => s.date)).size,
    todayOutsidePlan: input.todayOutsidePlan ?? false,
  };
  const startedOn = input.startedOn ?? null;
  const firstTarget = startedOn && weekStartOf(startedOn) === weekStart ? firstWeekTargetDays(targetDays, startedOn, input.fixedWeekdays) : targetDays;
  const firstWeek = firstTarget !== targetDays && weekTargetDays === firstTarget ? { from: targetDays, to: firstTarget } : null;
  const startsOn =
    startedOn && weekStartOf(startedOn) === weekStart && sessions.length === 0 && logs.length === 0 && weekTargetDays === firstTarget
      ? addDays(weekStart, 7)
      : null;
  const isLastDay = today === addDays(weekStart, 6);

  const recapWeek = input.gymHistoryFailed ? null : recapWeekStart(today, todaySessions.some((s) => s.status === "pending"));
  // Si no se pudo leer la semana pasada, no sabemos si quedó algo sin marcar: no se cierra.
  const recapStart = input.previousWeekFailed && recapWeek !== weekStart ? null : recapWeek;
  const recapData = recapStart
    ? weekRecap({ weekStart: recapStart, today, logs: history, gym: gymHistory, targetDays: input.lastWeekTarget !== undefined && recapStart !== weekStart ? input.lastWeekTarget : (weekTargets?.[recapStart] ?? targetDays) })
    : null;
  const recap = recapData
    ? recapView(recapData, name, {
        closed: recapStart !== weekStart,
        guidable: guidableGroups(input.userSports ?? []),
        unmarked: unmarkedSessions(Object.values(recapStart === weekStart ? sessionsByDay : (input.previousWeek?.sessionsByDay ?? {})).flat(), today).length,
      })
    : null;

  return {
    planId: input.planId ?? null,
    weekStart,
    today,
    sessionsByDay,
    userSports: (input.userSports ?? []).map((id) => ({ id, name: name(id) })),
    weekTargetDays,
    cards,
    nextPiece: input.nextPiece ?? null,
    routeSuggestions: routeSuggestions(input.routeLogs ?? []),
    gymSuggestions: exerciseSuggestions(input.gymNames ?? []),
    gymEnabled: input.gymEnabled ?? true,
    theme,
    minutes,
    days,
    futurePending,
    hasPlan: sessions.length > 0,
    starting: input.starting ?? false,
    todaySessions,
    next,
    slides,
    firstWeek,
    startsOn,
    consistency,
    isLastDay,
    recap,
    previousWeek: input.previousWeek ?? null,
  };
}

/** Constancia según lo que se ve en pantalla (incluye el registro optimista de hoy). Reglas: core. */
export function consistencyNow(m: TodayModel): LiveConsistency {
  return liveConsistency(m.consistency, {
    todayActive: m.consistency.todayOutsidePlan || m.todaySessions.some((s) => s.status === "done"),
    todayPending: m.todaySessions.some((s) => s.status === "pending"),
  });
}

/** ¿La meta de esta semana ya se cumplió o todavía se alcanza con lo planificado? */
export function weekWithinReach(m: TodayModel): boolean {
  const now = consistencyNow(m);
  // Meta 0 (quitaste todos los días de esta semana): no hay nada que alcanzar.
  return now.targetDays === 0 || consistencyOutlook(now.activeDays, now.targetDays, now.remainingDays).reachable;
}

/** ¿"No pude" puede ofrecer otro día? Hace falta un plan guardado y que quede algún día en la semana. */
export function canRelocateToday(m: TodayModel): boolean {
  return m.planId !== null && !m.isLastDay;
}

const days = (k: number) => (k === 1 ? "1 día" : `${k} días`);

/**
 * Texto honesto de la semana (constancia, ADR 0016), calculado desde el MISMO estado que se muestra
 * (así coincide con el carrusel incluso durante la actualización optimista).
 * `withCount: false`: donde los días ya están a la vista (el aro de Inicio, ADR 0041), solo lo que falta.
 */
export function honestText(m: TodayModel, withCount = true): string {
  if (m.startsOn) return "¿Quieres partir antes? Toca un día desde hoy y agrega una sesión.";
  const text = weekText(m, withCount);
  if (!m.firstWeek) return text;
  return `${text} Partiste con la semana ya empezada, así que por esta semana tu meta es de ${days(m.firstWeek.to)}, no de ${m.firstWeek.from}.`;
}

function weekText(m: TodayModel, withCount: boolean): string {
  const now = consistencyNow(m);
  const o = consistencyOutlook(now.activeDays, now.targetDays, now.remainingDays);
  const { activeDays: a, targetDays: t } = now;
  if (!validTargetDays(t)) return `Llevas ${days(a)} con entrenamiento esta semana.`;
  const count = withCount ? `Llevas ${a} de ${t} días. ` : "";
  if (o.met) return `Cumpliste tu semana${withCount ? `: ${a} de ${t} días` : ""}. Lo que sumes desde ahora es extra.`;
  if (!m.hasPlan) {
    return a === 0
      ? "Esta semana no hay sesiones planificadas en tus horarios. Revisa tus horarios en Ajustes."
      : `${count}Esta semana no hay sesiones planificadas: revisa tus horarios en Ajustes.`;
  }
  if (now.remainingDays === 0) {
    return m.isLastDay
      ? `${withCount ? `Terminaste la semana con ${a} de ${t} días: te` : "Terminó la semana y te"} ${o.needed === 1 ? "faltó 1 día" : `faltaron ${o.needed} días`}.`
      : `${withCount ? `Llevas ${a} de ${t} días y no` : "No"} te quedan días planificados: te ${o.needed === 1 ? "falta 1" : `faltan ${o.needed}`}. Puedes sumar un día fuera del plan.`;
  }
  if (o.reachable) {
    const plan = now.remainingDays === 1 ? "queda 1 día con sesión" : `quedan ${now.remainingDays} días con sesión`;
    const need = o.needed === now.remainingDays ? (o.needed === 1 ? "tienes que cumplirlo" : "tienes que cumplirlos todos") : `basta con cumplir ${days(o.needed)}`;
    return `${count}Te ${o.needed === 1 ? "falta 1" : `faltan ${o.needed}`} y ${plan}: ${need}.`;
  }
  return `${count}Aunque cumplas todo lo planificado, llegas a ${days(o.maxDays)}: esta semana te ${t - o.maxDays === 1 ? "faltaría 1 día" : `faltarían ${t - o.maxDays} días`}.`;
}

const MAX_ROUTE_SUGGESTIONS = 20;
/** Un nombre por cerro (sin distinguir mayúsculas ni tildes), con la forma más reciente; el más reciente primero. */
export function routeSuggestions(routeLogs: SessionLog[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of [...routeLogs].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))) {
    if (l.sportId !== "hiking" || !l.routeName) continue;
    const name = cleanRouteName(l.routeName);
    if (name === null || seen.has(routeKey(name))) continue;
    seen.add(routeKey(name));
    out.push(name);
    if (out.length === MAX_ROUTE_SUGGESTIONS) break;
  }
  return out;
}
