import {
  addDays,
  datesOfWeek,
  dayContexts,
  effectiveTargetDays,
  freeWindows,
  weekTargetsOf,
  isStarting,
  isValidLog,
  preferPart,
  progressionSuggestion,
  recentMaxBySport,
  weekStartOf,
  weighReminder,
  type EventCategory,
  type Experience,
  type GymRow,
  type ProgressionSuggestion,
  type SessionLog,
} from "@coach/core";
import { cookies } from "next/headers";

/** Máximo de registros del historial (holgado para 53 semanas de un usuario). */
const HISTORY_LIMIT = 2000;
/** Trekkings con nombre que se leen (comparación y sugerencias). Es global, no por cerro: con más de 500, "tu mejor vez"
 * ignora las más antiguas (lejano: revisar si algún día se acerca). */
const ROUTE_LIMIT = 500;
/** Filas de gimnasio del historial, las más recientes (sugerencias, mejores pesos, volumen). Las de esta semana se leen aparte y completas para corregir. */
const GYM_LIMIT = 3000;
/** Dos semanas tienen a lo más ~14 sesiones × 30 filas; con esto no se corta. */
const GYM_WEEK_LIMIT = 1000;
/** Registros leídos para los logros (como en Progreso). Si se llega al límite, no se destacan logros. */
const ACHIEVEMENT_LOGS = 5000;
import { redirect } from "next/navigation";
import { AccountMenu } from "@/components/account/AccountMenu";
import { DiscoverCard } from "@/components/today/DiscoverCard";
import { NewsSheet } from "@/components/today/NewsSheet";
import { ProgressionCard } from "@/components/today/ProgressionCard";
import { TodayView } from "@/components/today/TodayView";
import { WeighCard } from "@/components/today/WeighCard";
import { WEIGH_SNOOZE_COOKIE, snoozedUntilFor } from "@/lib/body/snooze";
import { isSupabaseConfigured } from "@/lib/env";
import { dateIn, longDateEs, planNoteOf, startedOnOf, todayIn } from "@/lib/plan/dates";
import { showsPlanNote } from "@/lib/plan/edit-flow";
import { localParts, toDayEvent, zonedToInstant } from "@/lib/calendar/local";
import { syncCalendars } from "@/lib/calendar/sync";
import { adjustmentsOfWeek, type StoredRow } from "@/lib/plan/day-adjust";
import { ensureWeekPlan } from "@/lib/plan/plan-service";
import { PREVIEW_DEMOS, previewModel, previewRecapModel } from "@/lib/plan/preview";
import { nextPieceView } from "@/lib/bull-text";
import { ACHIEVEMENT_COLUMNS, achievementsOfRows, logAchievementsOf, type LogRow } from "@/lib/plan/achievements-input";
import { gymWeekBySession } from "@/lib/plan/gym-input";
import { fetchAll, type FetchPage } from "@/lib/supabase/fetch-all";
import { parseLastProgression, progressionView } from "@/lib/plan/progression-text";
import { parseReasons } from "@/lib/plan/reason-text";
import { routineOf, weekdaysOf } from "@/lib/plan/routine";
import { buildPreviousWeek } from "@/lib/plan/previous-week";
import { buildTodayModel, weekWithinReach, type PlanSessionRow } from "@/lib/plan/today-model";
import { hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const SESSION_COLUMNS =
  "planned_sessions(id, date, sport_id, duration_min, intensity, status, reasons, alt_sport_id, alt_duration_min, edited_by_user)" as const;

type Props = { searchParams: Promise<{ demo?: string; peso?: string; progresion?: string; cierre?: string; novedades?: string }> };

/**
 * Pantalla Hoy (fase 1c): tu plan real de la semana y check-in.
 * Sin Supabase configurado muestra una vista previa con datos de ejemplo (`?demo=tennis`, `?demo=hiking`, `?demo=football`, `?demo=running`, `?demo=gym`, `?demo=bodyweight`).
 */
export default async function Home({ searchParams }: Props) {
  if (!isSupabaseConfigured()) {
    const { demo, peso, progresion, cierre, novedades } = await searchParams;
    const { model, today } = cierre ? previewRecapModel() : previewModel(PREVIEW_DEMOS.find((x) => x === demo) ?? "swimming");
    // `?cierre=1` muestra el cierre de semana; `?novedades=1`, la tarjeta de novedades;
    // `?peso=1` muestra la tarjeta de pesaje; `?progresion=minutes|days|down`, la de progresión (ADR 0021, P4b).
    const demoSuggestion: ProgressionSuggestion | null =
      progresion === "minutes"
        ? { direction: "up", change: "minutes", sportId: "swimming", from: 45, to: 50, weeks: 3 }
        : progresion === "days"
          ? { direction: "up", change: "days", from: 3, to: 4, weeks: 3 }
          : progresion === "down"
            ? { direction: "down", change: "days", from: 4, to: 3, weeks: 2 }
            : null;
    const notice =
      peso || demoSuggestion || novedades ? (
        <>
          {novedades && <NewsSheet userId={null} startedOn="2000-01-01" />}
          {demoSuggestion && (
            <ProgressionCard
              suggestion={demoSuggestion}
              view={progressionView(demoSuggestion, (id) => (id === "swimming" ? "Natación" : id))}
              weekStart={weekStartOf(today)}
            />
          )}
          {peso && <WeighCard reminder={{ due: true, reason: "interval", daysSince: 29 }} />}
        </>
      ) : undefined;
    return <TodayView model={model} dateLabel={longDateEs(today)} preview notice={notice} />;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, timezone, setup_completed_at, target_days_per_week, weigh_reminder")
    .eq("id", user.id)
    .single();
  if (!profile) return <ErrorState message="No se pudo cargar tu perfil. Recarga la página." />;
  if (!profile.setup_completed_at) redirect("/configuracion");

  const today = todayIn(profile.timezone);
  const weekStart = weekStartOf(today);
  // La semana anterior también se puede registrar y corregir (ADR 0035).
  const prevStart = addDays(weekStart, -7);

  // El plan lo crea el servidor (secret key), después de validatePlan(). Ver ADR 0011.
  if (!hasSecretKey()) {
    return <ErrorState message="Falta configurar SUPABASE_SECRET_KEY en el servidor para crear tu plan." />;
  }
  // Calendario (ADR 0013): se lee si está desactualizado (descarga máx. 5 s + lectura acotada); si falla, se sigue con lo último que se sabía.
  await syncCalendars(user.id, today, profile.timezone || "America/Santiago").catch((e) => {
    console.error("[home] calendario", e instanceof Error ? e.message : e);
  });
  try {
    await ensureWeekPlan(user.id, today);
  } catch (e) {
    console.error("[home] no se pudo crear el plan", e);
    return <ErrorState message="No se pudo armar tu plan de la semana. Recarga la página en un momento." />;
  }

  const tz = profile.timezone || "America/Santiago";
  // Lectura con la sesión del usuario: RLS garantiza que solo vea lo suyo.
  const [planRes, logsRes, sportsRes, adjustRes, historyRes, weightRes, userSportsRes, weekAdjustRes, routeRes, progressionRes, gymWeekRes, gymRes, allLogsRes, prevPlanRes, slotsRes, eventsRes, experienceRes, calendarsRes, routineRes] = await Promise.all([
    supabase
      .from("weekly_plans")
      .select(`id, created_at, ${SESSION_COLUMNS}`)
      .eq("week_start", weekStart)
      .eq("is_current", true)
      .maybeSingle(),
    supabase
      .from("session_logs")
      .select("planned_session_id, date, sport_id, duration_min, distance_m, elevation_gain_m, intensity, rpe, source")
      .gte("date", prevStart)
      .lte("date", today),
    supabase.from("sports").select("id, name"),
    // Ajustes hechos tocando un día (ADR 0014): el día elegido es date_to.
    supabase
      .from("context_overrides")
      .select("date_from, date_to, anchor_date, away, available_facilities, load, no_training")
      .eq("source", "tap")
      .gte("date_to", weekStart)
      .lte("date_to", addDays(weekStart, 6))
      .order("created_at")
      .order("id"),
    // Historial para la racha (hasta 52 semanas completas) y las comparaciones (ADR 0016), columnas mínimas.
    supabase
      .from("session_logs")
      .select("planned_session_id, date, sport_id, duration_min, distance_m, elevation_gain_m, intensity, source")
      .gte("date", addDays(weekStart, -7 * 53))
      .lte("date", today)
      .order("date", { ascending: false })
      .limit(HISTORY_LIMIT),
    // Último pesaje: la fecha decide el recordatorio; el peso, la energía estimada de las tarjetas (se calcula aquí,
    // en el servidor: el peso no se envía al navegador).
    supabase.from("body_weights").select("measured_on, weight_kg").order("measured_on", { ascending: false }).limit(1).maybeSingle(),
    // Tus deportes, en tu orden de preferencia (para editar o agregar sesiones).
    supabase
      .from("user_sports")
      .select("sport_id, preference, typical_duration_min")
      .order("preference", { ascending: false })
      .order("sport_id"),
    // Semanas con meta propia (quitaste o agregaste días, ADR 0018 §4): cuentan así para la racha.
    supabase
      .from("weekly_plans")
      .select("week_start, target_days_adjust")
      .eq("is_current", true)
      .neq("target_days_adjust", 0)
      // Todas las semanas (no solo el último año): los logros de racha recorren todo el historial, como en Progreso.
      .lte("week_start", weekStart),
    // Tus trekkings con nombre (ADR 0020): comparar el mismo cerro y sugerir nombres. Sin límite de fecha.
    supabase
      .from("session_logs")
      .select("planned_session_id, date, sport_id, duration_min, distance_m, elevation_gain_m, route_name, source")
      .eq("sport_id", "hiking")
      .not("route_name", "is", null)
      .lte("date", today)
      .order("date", { ascending: false })
      .limit(ROUTE_LIMIT),
    // Progresión (ADR 0021, P4b): consulta aparte y no crítica; si falla (o falta la migración), no hay tarjeta.
    supabase.from("profiles").select("focus_sport_id, last_progression").eq("id", user.id).maybeSingle(),
    // Ejercicios del gimnasio (ADR 0019, paso 5), consultas aparte y no críticas (si fallan o falta la 0021, no rompen Hoy).
    // a) Los de esta semana y la anterior, completos: son los que se corrigen (una lista cortada borraría filas al guardar).
    supabase
      .from("log_exercises")
      .select("log_id, position, exercise, sets, reps, kg, session_logs!inner(date, planned_session_id, source, sport_id)")
      .eq("session_logs.sport_id", "gym")
      .gte("session_logs.date", prevStart)
      .lte("session_logs.date", today)
      .limit(GYM_WEEK_LIMIT),
    // b) Historial: los más recientes primero (si se corta, se pierde lo más antiguo y no se afirman récords).
    // Por páginas (fetchAll): PostgREST corta cada respuesta en su "Max rows" y "completo" debe ser verdad.
    fetchAll(
      (from, to, withCount) =>
        supabase
          .from("log_exercises")
          .select("log_id, position, exercise, sets, reps, kg, session_logs!inner(date, sport_id, planned_session_id, source)", withCount ? { count: "exact" } : undefined)
          .eq("session_logs.sport_id", "gym")
          .lte("session_logs.date", today)
          .order("session_logs(date)", { ascending: false })
          // Desempate estable, necesario para leer por páginas sin saltar ni repetir filas.
          .order("log_id")
          .order("position")
          .range(from, to),
      GYM_LIMIT,
      { key: (r) => `${r.log_id}:${r.position}` },
    ),
    // Todo el historial, para los logros (columnas mínimas). En paralelo con lo demás: no suma una espera aparte.
    fetchAll<LogRow>(
      (from, to, withCount) =>
        supabase
          .from("session_logs")
          .select(ACHIEVEMENT_COLUMNS, withCount ? { count: "exact" } : undefined)
          .lte("date", today)
          .order("date", { ascending: false })
          // El mismo día, en el orden en que se registraron: el hito es de la sesión que lo cruzó.
          .order("created_at")
          .order("id")
          .range(from, to) as unknown as PromiseLike<FetchPage<LogRow>>,
      ACHIEVEMENT_LOGS,
      // Con más registros que el máximo no se dice nada: no vale la pena leer todas las páginas.
      { key: (r) => r.id, stopIfOver: true },
    ),
    // El plan de la semana anterior. No es crítico: si falla, Hoy sale igual, sin ella.
    supabase.from("weekly_plans").select(`id, ${SESSION_COLUMNS}`).eq("week_start", prevStart).eq("is_current", true).maybeSingle(),
    // Tus horarios y lo ocupado en el calendario, para decir a qué hora cabe cada sesión (ADR 0038). Tampoco es crítico.
    supabase.from("availability").select("weekday, start_time, end_time"),
    supabase
      .from("calendar_events")
      .select("starts_at, ends_at, all_day, category")
      .lt("starts_at", zonedToInstant(addDays(weekStart, 8), 0, tz).toISOString())
      .gt("ends_at", zonedToInstant(weekStart, 0, tz).toISOString()),
    // Cómo partió y si conectó un calendario (ADR 0045). Tampoco son críticos.
    supabase.from("profiles").select("experience").eq("id", user.id).maybeSingle(),
    supabase.from("calendar_connections").select("id").limit(1),
    // Tu plan fijo (ADR 0047), para decir primero tu franja habitual. No es crítico aquí.
    supabase.from("routine_sessions").select("weekday, sport_id, part"),
  ]);
  if (planRes.error || logsRes.error || sportsRes.error || adjustRes.error || historyRes.error || userSportsRes.error || weekAdjustRes.error) {
    console.error(
      "[home] error al leer",
      planRes.error ?? logsRes.error ?? sportsRes.error ?? adjustRes.error ?? historyRes.error ?? userSportsRes.error ?? weekAdjustRes.error,
    );
    return <ErrorState message="No se pudo cargar tu semana. Recarga la página." />;
  }

  // Si el plan vigente se reacomodó hoy (adaptación diaria, ADR 0017 §4), Hoy dice por qué. Si falla, no se muestra.
  let planNote: string | null = null;
  if (planRes.data && dateIn(profile.timezone, planRes.data.created_at as string) === today) {
    const change = await supabase
      .from("plan_changes")
      .select("trigger, explanation")
      .eq("to_plan_id", planRes.data.id)
      .maybeSingle();
    // Se explica lo que cambió sin que lo pidieras (adaptación diaria, una sesión tuya reemplazada, lo reacomodado).
    if (showsPlanNote(change.data?.trigger as string | undefined, change.data?.explanation as string | undefined)) {
      planNote = planNoteOf(change.data?.explanation as string);
    }
  }
  const sessions = toSessionRows(planRes.data?.planned_sessions);
  if (prevPlanRes.error) console.error("[home] semana anterior", prevPlanRes.error);
  const logs: SessionLog[] = (logsRes.data ?? []).filter((l) => l.date >= weekStart).map((l) => ({
    date: l.date,
    sportId: l.sport_id,
    durationMin: l.duration_min,
    distanceM: l.distance_m ?? undefined,
    elevationGainM: l.elevation_gain_m ?? undefined,
    intensity: l.intensity ?? undefined,
    rpe: l.rpe ?? undefined,
    source: l.source,
  }));
  // No es crítico: si falla, la tarjeta no compara cerros y no hay sugerencias.
  if (routeRes.error) console.error("[home] rutas", routeRes.error);
  const routeRows = routeRes.error ? [] : (routeRes.data ?? []);
  const routeNameBySession = new Map(
    routeRows.filter((l) => l.planned_session_id && l.source === "tap").map((l) => [l.planned_session_id as string, l.route_name as string]),
  );
  // Filas de gimnasio en orden (fecha, registro, posición): así "el escrito después" es siempre el mismo (core: gym.ts).
  type GymJoin = { date: string; planned_session_id?: string | null; source?: string };
  const joined = (r: { session_logs: unknown }) => (Array.isArray(r.session_logs) ? r.session_logs[0] : r.session_logs) as GymJoin | undefined;
  const byDateLogPos = (a: { date: string; logId: string; position: number }, b: { date: string; logId: string; position: number }) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : a.logId < b.logId ? -1 : a.logId > b.logId ? 1 : a.position - b.position;
  // a) Esta semana (core del flujo de corregir; ver gymWeekBySession).
  const gymWeek = gymWeekBySession(
    (gymWeekRes.data ?? []).map((r) => {
      const l = joined(r);
      return {
        logId: r.log_id as string,
        position: r.position as number,
        date: l?.date ?? "",
        sessionId: l?.planned_session_id ?? null,
        source: l?.source ?? "",
        exercise: r.exercise as string,
        sets: r.sets as number,
        reps: r.reps as number,
        kg: r.kg as number | string | null,
      };
    }),
    gymWeekRes.error,
    GYM_WEEK_LIMIT,
  );
  if (gymWeek.state === "off") console.warn("[home] falta la migración 0021: sin formulario de ejercicios");
  else if (gymWeek.state === "unavailable") console.error("[home] ejercicios de la semana", gymWeekRes.error ?? "lista en el límite");
  // b) Sugerencias: no crítico.
  if (gymRes.error && gymWeek.state !== "off") console.error("[home] ejercicios", gymRes.error);
  const gymHistoryComplete = !gymRes.error && gymRes.complete;
  if (!gymRes.error && !gymHistoryComplete) console.warn("[home] ejercicios truncados: sin récords; se sugieren los más recientes");
  const gymFlat = (gymRes.error ? [] : gymRes.rows)
    .map((r) => {
      const l = joined(r);
      return {
        date: l?.date ?? "",
        logId: r.log_id as string,
        sessionId: l?.source === "tap" ? (l.planned_session_id ?? null) : null,
        tap: l?.source === "tap",
        position: r.position as number,
        row: { exercise: r.exercise as string, sets: r.sets as number, reps: r.reps as number, kg: r.kg === null ? null : Number(r.kg) },
      };
    })
    .filter((x) => x.date !== "")
    .sort(byDateLogPos);
  const gymNames = gymFlat.map((x) => ({ date: x.date, exercise: x.row.exercise }));
  // Sesiones de gimnasio con ejercicios (para la tarjeta y la lámina), una por registro.
  const gymSessionsMap = new Map<string, { logId: string; sessionId: string | null; tap: boolean; date: string; rows: GymRow[] }>();
  for (const x of gymFlat) {
    const s = gymSessionsMap.get(x.logId) ?? { logId: x.logId, sessionId: x.sessionId, tap: x.tap, date: x.date, rows: [] };
    s.rows.push(x.row);
    gymSessionsMap.set(x.logId, s);
  }
  const gymHistory = [...gymSessionsMap.values()];
  const loggedBySession = Object.fromEntries(
    (logsRes.data ?? [])
      .filter((l) => l.planned_session_id && l.source === "tap")
      .map((l) => [
        l.planned_session_id as string,
        {
          // Lo que hiciste (con plan B puede ser otro deporte que el de la sesión).
          sportId: l.sport_id,
          durationMin: l.duration_min,
          distanceM: l.distance_m,
          elevationM: l.elevation_gain_m,
          // Del registro con nombre (consulta aparte, tolerante a fallos): Hoy no depende de la columna nueva.
          routeName: routeNameBySession.get(l.planned_session_id as string) ?? null,
          intensity: l.intensity,
          ...(l.sport_id === "gym" && gymWeek.state === "unavailable" ? { exercisesUnavailable: true } : {}),
          ...(l.sport_id === "gym" && gymWeek.state === "ok"
            ? { exercises: gymWeek.bySession.get(l.planned_session_id as string) ?? [] }
            : {}),
        },
      ]),
  );
  const sportNames = Object.fromEntries((sportsRes.data ?? []).map((s) => [s.id, s.name]));

  if ((historyRes.data ?? []).length >= HISTORY_LIMIT) console.warn("[home] historial truncado: la racha podría quedar corta");
  const history: SessionLog[] = (historyRes.data ?? []).map((l) => ({
    date: l.date,
    sportId: l.sport_id,
    durationMin: l.duration_min,
    distanceM: l.distance_m ?? undefined,
    elevationGainM: l.elevation_gain_m ?? undefined,
    intensity: l.intensity ?? undefined,
    source: l.source,
  }));
  // ¿Hoy hay un registro válido que no es de una sesión planificada de hoy (chat, import)?
  const todayIds = new Set(sessions.filter((s) => s.date === today).map((s) => s.id));
  const todayOutsidePlan = (historyRes.data ?? []).some(
    (l) => l.date === today && isValidLog({ durationMin: l.duration_min }) && !(l.planned_session_id && todayIds.has(l.planned_session_id)),
  );

  const { byDay, derivedFrom } = adjustmentsOfWeek((adjustRes.data ?? []) as StoredRow[]);
  const baseTarget = effectiveTargetDays(profile.target_days_per_week ?? 3, 0);
  const weekAdjusts = (weekAdjustRes.data ?? []).map((w) => ({ weekStart: w.week_start as string, adjust: w.target_days_adjust as number }));
  const startedOn = startedOnOf(profile);
  const routine = routineOf(routineRes);
  if (routine === "error") console.error("[home] plan fijo", routineRes.error);
  const fixedWeekdays = weekdaysOf(routine);
  const weekTargets = weekTargetsOf(baseTarget, startedOn, weekAdjusts, fixedWeekdays);
  // Logros de cada sesión de esta semana y la anterior (ADR 0022, 3a-2) y la próxima pieza del toro (ADR 0030). Con historial fallido
  // o incompleto no se dice nada (sería afirmar algo falso).
  if (allLogsRes.error) console.error("[home] historial para logros", allLogsRes.error);
  else if (!allLogsRes.complete) console.warn("[home] historial largo: sin destacar logros");
  const achievementsReady = allLogsRes.complete && !allLogsRes.error;
  const achievementContext = { today, weekStart: prevStart, targetDays: baseTarget, weekTargets };
  const earned = achievementsOfRows(achievementsReady ? allLogsRes.rows : [], achievementContext);
  const logAchievements = logAchievementsOf(allLogsRes.rows, achievementsReady, achievementContext, earned);

  const routeLogs: SessionLog[] = routeRows.map((l) => ({
    date: l.date,
    sportId: l.sport_id,
    durationMin: l.duration_min,
    distanceM: l.distance_m ?? undefined,
    elevationGainM: l.elevation_gain_m ?? undefined,
    routeName: l.route_name ?? undefined,
    source: l.source,
  }));
  // Si esta semana aceptaste subir o bajar días, la semana pasada se cierra con la meta que tenía (ADR 0039).
  const lastStep = parseLastProgression(progressionRes.data?.last_progression);
  const lastWeekTarget =
    lastStep?.change === "days" && lastStep.at >= weekStart
      ? (weekTargetsOf(lastStep.from, startedOn, weekAdjusts, fixedWeekdays)[prevStart] ?? lastStep.from)
      : undefined;
  // Sin horarios o sin calendario no se afirma ninguna hora.
  if (slotsRes.error || eventsRes.error) console.error("[home] horarios", slotsRes.error ?? eventsRes.error);
  const week = datesOfWeek(weekStart);
  const usualPart = new Map(routine === "error" ? [] : (routine ?? []).map((r) => [week[r.weekday], r.part]));
  const usualFirst = (windows: ReturnType<typeof freeWindows>) =>
    Object.fromEntries(Object.entries(windows).map(([d, list]) => [d, usualPart.has(d) ? preferPart(list, usualPart.get(d)!) : list]));
  const freeTime =
    slotsRes.error || eventsRes.error
      ? null
      : {
          windows: usualFirst(freeWindows(
            dayContexts(
              (eventsRes.data ?? []).map((e) =>
                toDayEvent({ allDay: e.all_day, startsAt: e.starts_at, endsAt: e.ends_at, category: e.category as EventCategory }, tz),
              ),
              week,
            ),
            (slotsRes.data ?? []).map((a) => ({ weekday: a.weekday, startTime: a.start_time, endTime: a.end_time })),
            week,
          )),
          nowMin: localParts(new Date(), tz).min,
        };
  const shared = {
    today, sportNames, loggedBySession, gymNames, gymHistory, gymHistoryComplete, logAchievements, history, weekTargets, startedOn, fixedWeekdays, routeLogs,
    gymHistoryFailed: Boolean(gymRes.error) && gymWeek.state !== "off",
    gymEnabled: gymWeek.state !== "off",
    targetDays: baseTarget,
    weightKg: weightRes.error ? null : Number(weightRes.data?.weight_kg) || null,
  };
  const model = buildTodayModel({
    ...shared,
    weekStart, sessions, logs, adjustments: byDay, derivedFrom, todayOutsidePlan, freeTime,
    lastWeekTarget,
    starting: isStarting((experienceRes.data?.experience as Experience | null | undefined) ?? null, history, today, baseTarget),
    nextPiece: nextPieceView(earned, achievementsReady),
    planId: (planRes.data?.id as string | undefined) ?? null,
    userSports: (userSportsRes.data ?? []).map((u) => u.sport_id as string),
    previousWeekFailed: Boolean(prevPlanRes.error),
    previousWeek: buildPreviousWeek({
      ...shared,
      // La misma meta que usa el cierre: las dos frases no pueden decir números distintos.
      weekTargets: lastWeekTarget === undefined ? weekTargets : { ...weekTargets, [prevStart]: lastWeekTarget },
      weekStart: prevStart,
      sessions: toSessionRows(prevPlanRes.data?.planned_sessions),
      logs: [],
      planId: (prevPlanRes.data?.id as string | undefined) ?? null,
    }),
  });
  // Recordatorio de pesaje: si la consulta falla, simplemente no se muestra (no es crítico).
  const reminder = weightRes.error
    ? ({ due: false } as const)
    : weighReminder({
        enabled: profile.weigh_reminder ?? true,
        lastMeasuredOn: weightRes.data?.measured_on ?? null,
        today,
        snoozedUntil: snoozedUntilFor((await cookies()).get(WEIGH_SNOOZE_COOKIE)?.value, user.id),
      });
  // Progresión sugerida (ADR 0021, P4b): solo semanas completas; la tarjeta la acepta o la descarta el usuario.
  if (progressionRes.error) console.error("[home] progresión", progressionRes.error);
  const typicalBySport = Object.fromEntries(
    (userSportsRes.data ?? []).filter((u) => typeof u.typical_duration_min === "number").map((u) => [u.sport_id, u.typical_duration_min as number]),
  );
  const suggestion = progressionRes.error
    ? null
    : progressionSuggestion({
        logs: history,
        today,
        targetDays: baseTarget,
        // Subir la meta exige semanas completas: la primera a medias se mide aquí con la meta entera (ADR 0029).
        weekTargets: weekTargetsOf(baseTarget, null, weekAdjusts),
        focusSportId: (progressionRes.data?.focus_sport_id as string | null) ?? null,
        typicalBySport,
        recentMaxMin: recentMaxBySport(history, addDays(today, 1)),
        last: lastStep,
      });
  // Con la semana ya fuera de alcance no se ofrece subir los días de la meta: contradice la frase de la semana.
  const raisesDays = suggestion?.direction === "up" && suggestion.change === "days";
  const showSuggestion = suggestion && (!raisesDays || weekWithinReach(model));
  const progressionCard = showSuggestion ? (
    <ProgressionCard suggestion={suggestion} view={progressionView(suggestion, (id) => sportNames[id] ?? id)} weekStart={weekStart} />
  ) : null;

  return (
    <TodayView
      model={model}
      notice={
        <>
          <NewsSheet userId={user.id} startedOn={startedOn} />
          {progressionCard}
          <DiscoverCard userId={user.id} hasCalendar={calendarsRes.error ? null : (calendarsRes.data ?? []).length > 0} hasLogs={history.length > 0}>
            {reminder.due ? <WeighCard reminder={reminder} /> : null}
          </DiscoverCard>
        </>
      }
      planNote={planNote}
      dateLabel={longDateEs(today)}
      account={<AccountMenu name={profile.display_name ?? user.email ?? ""} />}
    />
  );
}

/** Filas de `planned_sessions` como las usa Hoy, en orden de fecha. */
function toSessionRows(rows: Record<string, unknown>[] | null | undefined): PlanSessionRow[] {
  return (rows ?? [])
    .map((s) => ({
      id: s.id as string,
      date: s.date as string,
      sportId: s.sport_id as string,
      durationMin: s.duration_min as number,
      intensity: s.intensity as PlanSessionRow["intensity"],
      status: s.status as PlanSessionRow["status"],
      ...(() => {
        const reasons = parseReasons(s.reasons);
        return reasons ? { reasons } : {};
      })(),
      ...(s.alt_sport_id && s.alt_duration_min ? { alt: { sportId: s.alt_sport_id as string, durationMin: s.alt_duration_min as number } } : {}),
      ...(s.edited_by_user ? { editedByUser: true } : {}),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function ErrorState({ message }: { message: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col justify-center px-6">
      <h1 className="font-display text-[34px] font-extrabold leading-none">Algo falló</h1>
      <p className="mt-3 text-[15px] leading-[1.45]" role="alert">
        {message}
      </p>
    </main>
  );
}
