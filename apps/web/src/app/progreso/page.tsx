import {
  addDays,
  consistencyStreak,
  isValidLog,
  dominantSportInRange,
  MAX_STREAK_WEEKS,
  personalRecords,
  progressSummary,
  weekStartOf,
  weeklyProgress,
  type SessionLog,
} from "@coach/core";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { todayIn } from "@/lib/plan/dates";
import { progressHeadline } from "@/lib/progress-text";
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
  return raw.map(([date, sportId, durationMin]) => ({ date, sportId: sportId === "swimming" ? main : sportId, durationMin, source: "tap" }));
}

export default async function ProgressPage({ searchParams }: { searchParams: Promise<{ demo?: string | string[] }> }) {
  let today = "2026-12-04";
  let logs: SessionLog[];
  let targetDays = 3;
  let recordLogs: SessionLog[] | null = null;
  let firstActivity: string | undefined;
  let sportNames: Record<string, string> = NAMES;
  const preview = !isSupabaseConfigured();

  if (preview) {
    const { demo } = await searchParams;
    logs = previewLogs(Array.isArray(demo) ? demo[0] : demo);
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
    const [recentRes, firstRes, allRes, sportsRes] = await Promise.all([
      supabase
        .from("session_logs")
        .select("date, sport_id, duration_min")
        .gte("date", addDays(weekStartOf(today), -7 * 53))
        .lte("date", today)
        .order("date", { ascending: false })
        .limit(ROWS),
      supabase
        .from("session_logs")
        .select("date")
        .gt("duration_min", 0)
        .lte("duration_min", 600)
        .lte("date", today)
        .order("date")
        .limit(1)
        .maybeSingle(),
      supabase.from("session_logs").select("date, sport_id, duration_min").lte("date", today).order("date", { ascending: false }).limit(ROWS),
      supabase.from("sports").select("id, name"),
    ]);
    if (recentRes.error || firstRes.error || allRes.error || sportsRes.error) {
      console.error("[progreso]", recentRes.error ?? firstRes.error ?? allRes.error ?? sportsRes.error);
      return <LoadError />;
    }
    if ((recentRes.data?.length ?? 0) >= ROWS || (allRes.data?.length ?? 0) >= ROWS) {
      console.warn("[progreso] historial truncado: las marcas o la racha pueden quedar incompletas");
    }
    logs = (recentRes.data ?? []).map(toLog);
    recordLogs = (allRes.data ?? []).map(toLog);
    firstActivity = firstRes.data?.date ?? undefined;
    sportNames = Object.fromEntries((sportsRes.data ?? []).map((s) => [s.id, s.name]));
  }

  const all = recordLogs ?? logs;
  // Sin la consulta aparte (vista previa), weeklyProgress toma el primer registro válido que recibe.
  const weeks = weeklyProgress(logs, today, targetDays, WEEKS, firstActivity);
  const summary = progressSummary(weeks, all.some(isValidLog));
  // Tema: el deporte con más minutos en la ventana que se muestra.
  const theme = themeFor(dominantSportInRange(logs, weeks[0]!.weekStart, today));

  return (
    <ProgressView
      theme={theme}
      headline={progressHeadline(summary, WEEKS)}
      weeks={weeks}
      summary={summary}
      // La misma racha que la lámina de Constancia en Hoy (hasta 52 semanas, no solo las 8 que se muestran).
      streak={consistencyStreak(logs, today, targetDays, MAX_STREAK_WEEKS)}
      records={personalRecords(all)}
      targetDays={targetDays}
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
