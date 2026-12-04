import {
  addDays,
  dominantSportInRange,
  goalStreak,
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
import { themeFor } from "@/lib/sport-theme";
import { createClient } from "@/lib/supabase/server";
import { ProgressView } from "./ProgressView";

export const metadata = { title: "Progreso — proyectoToro" };

const WEEKS = 8;
const NAMES = { swimming: "Natación", tennis: "Tenis", running: "Trote", bodyweight: "Peso corporal" };

/** Datos de ejemplo para la vista previa sin Supabase. */
function previewLogs(): SessionLog[] {
  const raw: [string, string, number][] = [
    ["2026-10-13", "swimming", 45], ["2026-10-21", "tennis", 60], ["2026-10-22", "swimming", 30],
    ["2026-11-04", "swimming", 60], ["2026-11-10", "tennis", 90], ["2026-11-12", "swimming", 45],
    ["2026-11-14", "swimming", 30], ["2026-11-18", "tennis", 60], ["2026-11-19", "swimming", 42],
    ["2026-11-24", "swimming", 50], ["2026-11-26", "tennis", 60], ["2026-11-28", "swimming", 45],
    ["2026-11-30", "swimming", 42], ["2026-12-03", "swimming", 42],
  ];
  return raw.map(([date, sportId, durationMin]) => ({ date, sportId, durationMin, source: "tap" }));
}

export default async function ProgressPage() {
  let today = "2026-12-04";
  let logs: SessionLog[];
  let goal = 150;
  let goals: Record<string, number> = {};
  let sportNames: Record<string, string> = NAMES;
  const preview = !isSupabaseConfigured();

  if (preview) {
    logs = previewLogs();
  } else {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) redirect("/login");

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("weekly_minutes_goal, timezone, setup_completed_at")
      .eq("id", user.id)
      .single();
    if (profileError || !profile) {
      console.error("[progreso] perfil", profileError);
      return <LoadError />;
    }
    if (!profile.setup_completed_at) redirect("/configuracion");
    today = todayIn(profile.timezone);
    goal = profile.weekly_minutes_goal;

    // RLS: solo filas del usuario. Todo el historial para las marcas; 8 semanas para el gráfico.
    const [logsRes, plansRes, sportsRes] = await Promise.all([
      supabase.from("session_logs").select("date, sport_id, duration_min").lte("date", today).order("date"),
      supabase.from("weekly_plans").select("week_start, target_minutes").eq("is_current", true).gte("week_start", addDays(weekStartOf(today), -7 * WEEKS)),
      supabase.from("sports").select("id, name"),
    ]);
    if (logsRes.error || plansRes.error || sportsRes.error) {
      console.error("[progreso]", logsRes.error ?? plansRes.error ?? sportsRes.error);
      return <LoadError />;
    }
    logs = (logsRes.data ?? []).map((l) => ({ date: l.date, sportId: l.sport_id, durationMin: l.duration_min, source: "tap" }));
    goals = Object.fromEntries((plansRes.data ?? []).map((p) => [p.week_start, p.target_minutes]));
    sportNames = Object.fromEntries((sportsRes.data ?? []).map((s) => [s.id, s.name]));
  }

  const firstActivity = logs[0]?.date;
  const weeks = weeklyProgress(logs, today, goals, WEEKS, goal, firstActivity);
  const summary = progressSummary(weeks, logs.length > 0);
  // Tema: el deporte con más minutos en la ventana que se muestra.
  const theme = themeFor(dominantSportInRange(logs, weeks[0]!.weekStart, today));

  return (
    <ProgressView
      theme={theme}
      headline={progressHeadline(summary, WEEKS)}
      weeks={weeks}
      summary={summary}
      streak={goalStreak(weeks)}
      records={personalRecords(logs)}
      goal={goal}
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
