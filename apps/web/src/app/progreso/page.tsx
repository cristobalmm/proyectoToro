import {
  achievements,
  addDays,
  consistencyStreak,
  firstWeekTargetDays,
  weekTargetsOf,
  isValidLog,
  dominantSportInRange,
  MAX_STREAK_WEEKS,
  personalRecords,
  progressSummary,
  weekStartOf,
  weeklyProgress,
  type GymRow,
  type SessionLog,
} from "@coach/core";
import { redirect } from "next/navigation";
import { achievementsView } from "@/lib/achievements-text";
import { bullView } from "@/lib/bull-text";
import { ACHIEVEMENT_COLUMNS, toFullLog, type LogRow } from "@/lib/plan/achievements-input";
import { fetchAll, type FetchPage } from "@/lib/supabase/fetch-all";
import { isSupabaseConfigured } from "@/lib/env";
import { startedOnOf, todayIn } from "@/lib/plan/dates";
import { progressHeadline } from "@/lib/progress-text";
import { routineOf, weekdaysOf } from "@/lib/plan/routine";
import { SPORT_THEMES, themeFor } from "@/lib/sport-theme";
import { createClient } from "@/lib/supabase/server";
import { ProgressView } from "./ProgressView";

export const metadata = { title: "Progreso — proyectoToro" };

const WEEKS = 8;
/** Filas máximas por consulta (PostgREST corta en 1000 por defecto si no se pide otra cosa). */
const ROWS = 5000;
const NAMES = {
  swimming: "Natación",
  tennis: "Tenis",
  running: "Trote",
  bodyweight: "Peso corporal",
  football: "Fútbol",
  hiking: "Trekking",
  gym: "Gimnasio",
};

/** Datos de ejemplo para la vista previa sin Supabase; `?demo=gym` (etc.) cambia la natación por ese deporte. */
function previewLogs(demo: string | undefined): SessionLog[] {
  const main = SPORT_THEMES.find((t) => t === demo) ?? "swimming";
  const raw: [string, string, number][] = [
    ["2026-10-13", "swimming", 45], ["2026-10-21", "tennis", 60], ["2026-10-22", "swimming", 30],
    ["2026-11-04", "swimming", 60], ["2026-11-10", "tennis", 90], ["2026-11-12", "swimming", 45],
    ["2026-11-14", "swimming", 30], ["2026-11-18", "tennis", 60], ["2026-11-19", "swimming", 42],
    ["2026-11-24", "swimming", 50], ["2026-11-26", "tennis", 60], ["2026-11-28", "swimming", 45],
    ["2026-11-30", "swimming", 42], ["2026-12-03", "swimming", 42],
  ];
  // Datos de ejemplo del deporte principal, para ver acumulados y récords (logros, ADR 0022).
  const extra = (durationMin: number, i: number): Partial<SessionLog> =>
    main === "swimming"
      ? { distanceM: Math.round((durationMin * (36 + i)) / 50) * 50 }
      : main === "running"
        ? { distanceM: Math.round(durationMin * (150 + i * 2)) }
        : main === "hiking"
          ? { routeName: "Cerro Manquehue", distanceM: 6000, elevationGainM: 600 }
          : {};
  return raw.map(([date, sportId, durationMin], i) =>
    sportId === "swimming"
      ? { date, sportId: main, durationMin: main === "hiking" ? durationMin * 3 - i * 2 : durationMin, source: "tap", ...extra(durationMin, i) }
      : { date, sportId, durationMin, source: "tap" },
  );
}

/** Pesos de ejemplo para la vista previa del gimnasio. */
const PREVIEW_GYM: (GymRow & { date: string })[] = [
  { date: "2026-11-12", exercise: "Sentadilla", sets: 5, reps: 5, kg: 70 },
  { date: "2026-11-28", exercise: "Sentadilla", sets: 5, reps: 5, kg: 80 },
  { date: "2026-12-03", exercise: "Press de banca", sets: 3, reps: 8, kg: 47.5 },
];

export default async function ProgressPage({ searchParams }: { searchParams: Promise<{ demo?: string | string[] }> }) {
  let today = "2026-12-04";
  let logs: SessionLog[];
  let targetDays = 3;
  let recordLogs: SessionLog[] | null = null;
  /** El historial completo cupo en ROWS (si no, los logros no afirman acumulados ni récords). */
  let historyComplete = true;
  let gymRows: (GymRow & { date: string })[] = [];
  let gymMissing = false;
  /** Metas propias por semana (como en Hoy). */
  let weekTargets: Partial<Record<string, number>> = {};
  let firstWeekTarget: number | null = null; // solo si partiste con la semana empezada y no la ajustaste (ADR 0029)
  let firstWeekStart = "";
  let firstActivity: string | undefined;
  let sportNames: Record<string, string> = NAMES;
  const preview = !isSupabaseConfigured();

  if (preview) {
    const { demo } = await searchParams;
    logs = previewLogs(Array.isArray(demo) ? demo[0] : demo);
    if ((Array.isArray(demo) ? demo[0] : demo) === "gym") gymRows = PREVIEW_GYM;
  } else {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) redirect("/login");

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("target_days_per_week, timezone, setup_completed_at")
      .eq("id", user.id)
      .single();
    if (profileError || !profile) {
      console.error("[progreso] perfil", profileError);
      return <LoadError />;
    }
    if (!profile.setup_completed_at) redirect("/configuracion");
    today = todayIn(profile.timezone);
    targetDays = profile.target_days_per_week ?? 3;

    // RLS: solo filas del usuario.
    // - Gráfico y racha: las últimas 53 semanas, de la más nueva a la más antigua (igual que Hoy), así nunca se
    //   pierden los registros recientes si hay muchos.
    // - Primera actividad válida: una fila aparte (para no marcar como "fallidas" semanas antes de empezar).
    // - Marcas: todo el historial, hasta ROWS filas recientes.
    const toLog = (l: { date: string; sport_id: string; duration_min: number }): SessionLog => ({
      date: l.date, sportId: l.sport_id, durationMin: l.duration_min, source: "tap",
    });
    const [recentRes, firstRes, allRes, sportsRes, gymRes, weekAdjustRes, routineRes] = await Promise.all([
      // Por páginas (fetchAll): PostgREST corta cada respuesta en su "Max rows" (1.000 por defecto).
      fetchAll(
        (from, to, withCount) =>
          supabase
            .from("session_logs")
            .select("id, date, sport_id, duration_min", withCount ? { count: "exact" } : undefined)
            .gte("date", addDays(weekStartOf(today), -7 * 53))
            .lte("date", today)
            .order("date", { ascending: false })
            .order("id")
            .range(from, to),
        ROWS,
        { key: (r) => r.id as string },
      ),
      supabase
        .from("session_logs")
        .select("date")
        .gt("duration_min", 0)
        .lte("duration_min", 600)
        .lte("date", today)
        .order("date")
        .limit(1)
        .maybeSingle(),
      fetchAll<LogRow>(
        (from, to, withCount) =>
          supabase
            .from("session_logs")
            .select(ACHIEVEMENT_COLUMNS, withCount ? { count: "exact" } : undefined)
            .lte("date", today)
            .order("date", { ascending: false })
            .order("id")
            .range(from, to) as unknown as PromiseLike<FetchPage<LogRow>>,
        ROWS,
        { key: (r) => r.id },
      ),
      supabase.from("sports").select("id, name"),
      // Pesos del gimnasio (récords). No crítico: si falla o falta la migración 0021, no hay récords de gimnasio.
      fetchAll(
        (from, to, withCount) =>
          supabase
            .from("log_exercises")
            .select("log_id, position, exercise, sets, reps, kg, session_logs!inner(date, sport_id)", withCount ? { count: "exact" } : undefined)
            .eq("session_logs.sport_id", "gym")
            .lte("session_logs.date", today)
            .order("session_logs(date)", { ascending: false })
            .order("log_id")
            .order("position")
            .range(from, to),
        ROWS,
        { key: (r) => `${r.log_id}:${r.position}` },
      ),
      // Semanas con meta propia (ADR 0018 §4), como en Hoy: la misma racha en las dos pantallas. No crítico.
      supabase.from("weekly_plans").select("week_start, target_days_adjust").eq("is_current", true).neq("target_days_adjust", 0),
      supabase.from("routine_sessions").select("weekday, sport_id, part"),
    ]);
    if (recentRes.error || firstRes.error || allRes.error || sportsRes.error) {
      console.error("[progreso]", recentRes.error ?? firstRes.error ?? allRes.error ?? sportsRes.error);
      return <LoadError />;
    }
    if (!recentRes.complete || !allRes.complete) {
      console.warn("[progreso] historial truncado: las marcas o la racha pueden quedar incompletas");
    }
    logs = recentRes.rows.map(toLog);
    recordLogs = allRes.rows.map(toFullLog);
    historyComplete = allRes.complete;
    // Gimnasio: solo si la lista vino completa (una cortada podría dar un "mejor peso" que no lo es).
    if (gymRes.error) {
      console.error("[progreso] ejercicios", gymRes.error);
      gymMissing = true;
    } else if (!gymRes.complete) {
      console.warn("[progreso] ejercicios truncados: sin récords de gimnasio");
      gymMissing = true;
    } else {
      // Orden (fecha, registro, posición), el que espera bestWeights.
      gymRows = gymRes.rows
        .flatMap((r) => {
          const l = (Array.isArray(r.session_logs) ? r.session_logs[0] : r.session_logs) as { date: string } | undefined;
          return l ? [{ r, date: l.date, logId: r.log_id as string, position: r.position as number }] : [];
        })
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.logId < b.logId ? -1 : a.logId > b.logId ? 1 : a.position - b.position))
        .map(({ r, date }) => ({ date, exercise: r.exercise as string, sets: r.sets as number, reps: r.reps as number, kg: r.kg === null ? null : Number(r.kg) }));
    }
    if (weekAdjustRes.error) console.error("[progreso] metas por semana", weekAdjustRes.error);
    const startedOn = startedOnOf(profile);
    // Los días de tu plan fijo cuentan en la meta de la primera semana (ADR 0047).
    const fixedWeekdays = weekdaysOf(routineOf(routineRes));
    weekTargets = weekTargetsOf(targetDays, startedOn, (weekAdjustRes.data ?? []).map((w) => ({ weekStart: w.week_start as string, adjust: w.target_days_adjust as number })), fixedWeekdays);
    if (startedOn) {
      firstWeekStart = weekStartOf(startedOn);
      const goal = firstWeekTargetDays(targetDays, startedOn, fixedWeekdays);
      if (goal !== targetDays && weekTargets[firstWeekStart] === goal) firstWeekTarget = goal;
    }
    firstActivity = firstRes.data?.date ?? undefined;
    sportNames = Object.fromEntries((sportsRes.data ?? []).map((s) => [s.id, s.name]));
  }

  const all = recordLogs ?? logs;
  // Sin la consulta aparte (vista previa), weeklyProgress toma el primer registro válido que recibe.
  const weeks = weeklyProgress(logs, today, targetDays, WEEKS, firstActivity);
  const summary = progressSummary(weeks, all.some(isValidLog));
  // Tema: el deporte con más minutos en la ventana que se muestra.
  const theme = themeFor(dominantSportInRange(logs, weeks[0]!.weekStart, today));

  const earned = achievements({ logs: all, today, targetDays, weekTargets, gymRows, historyComplete });

  return (
    <ProgressView
      theme={theme}
      headline={progressHeadline(summary, WEEKS)}
      weeks={weeks}
      summary={summary}
      // La misma racha que la lámina de Constancia en Hoy (hasta 52 semanas, no solo las 8 que se muestran).
      streak={consistencyStreak(logs, today, targetDays, MAX_STREAK_WEEKS, weekTargets)}
      records={personalRecords(all)}
      bull={bullView(earned, !historyComplete)}
      achievements={achievementsView(earned, !historyComplete, gymMissing)}
      targetDays={targetDays}
      // El gráfico usa una sola línea de meta; si la primera semana tuvo otra, se dice (ADR 0029).
      firstWeekTarget={weeks.some((w) => w.weekStart === firstWeekStart) ? firstWeekTarget : null}
      sportNames={sportNames}
      preview={preview}
    />
  );
}

function LoadError() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col justify-center px-6">
      <p role="alert">No se pudo cargar tu progreso. Recarga la página.</p>
    </main>
  );
}
