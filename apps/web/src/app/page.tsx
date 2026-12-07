import { addDays, weekStartOf, type SessionLog } from "@coach/core";
import { redirect } from "next/navigation";
import { AccountMenu } from "@/components/account/AccountMenu";
import { TodayView } from "@/components/today/TodayView";
import { isSupabaseConfigured } from "@/lib/env";
import { longDateEs, todayIn } from "@/lib/plan/dates";
import { syncCalendars } from "@/lib/calendar/sync";
import { adjustmentsOfWeek, type StoredRow } from "@/lib/plan/day-adjust";
import { ensureWeekPlan } from "@/lib/plan/plan-service";
import { previewModel } from "@/lib/plan/preview";
import { buildTodayModel, type PlanSessionRow } from "@/lib/plan/today-model";
import { hasSecretKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<{ demo?: string }> };

/**
 * Pantalla Hoy (fase 1c): tu plan real de la semana y check-in.
 * Sin Supabase configurado muestra una vista previa con datos de ejemplo (`?demo=tennis`).
 */
export default async function Home({ searchParams }: Props) {
  if (!isSupabaseConfigured()) {
    const { demo } = await searchParams;
    const { model, today } = previewModel(demo === "tennis" ? "tennis" : "swimming");
    return <TodayView model={model} dateLabel={longDateEs(today)} preview />;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, weekly_minutes_goal, timezone, setup_completed_at")
    .eq("id", user.id)
    .single();
  if (!profile) return <ErrorState message="No se pudo cargar tu perfil. Recarga la página." />;
  if (!profile.setup_completed_at) redirect("/configuracion");

  const today = todayIn(profile.timezone);
  const weekStart = weekStartOf(today);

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

  // Lectura con la sesión del usuario: RLS garantiza que solo vea lo suyo.
  const [planRes, logsRes, sportsRes, adjustRes] = await Promise.all([
    supabase
      .from("weekly_plans")
      .select("planned_sessions(id, date, sport_id, duration_min, intensity, status)")
      .eq("week_start", weekStart)
      .eq("is_current", true)
      .maybeSingle(),
    supabase
      .from("session_logs")
      .select("planned_session_id, date, sport_id, duration_min, distance_m, intensity, rpe, source")
      .gte("date", weekStart)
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
  ]);
  if (planRes.error || logsRes.error || sportsRes.error || adjustRes.error) {
    console.error("[home] error al leer", planRes.error ?? logsRes.error ?? sportsRes.error ?? adjustRes.error);
    return <ErrorState message="No se pudo cargar tu semana. Recarga la página." />;
  }

  const sessions: PlanSessionRow[] = (planRes.data?.planned_sessions ?? [])
    .map((s: Record<string, unknown>) => ({
      id: s.id as string,
      date: s.date as string,
      sportId: s.sport_id as string,
      durationMin: s.duration_min as number,
      intensity: s.intensity as PlanSessionRow["intensity"],
      status: s.status as PlanSessionRow["status"],
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const logs: SessionLog[] = (logsRes.data ?? []).map((l) => ({
    date: l.date,
    sportId: l.sport_id,
    durationMin: l.duration_min,
    distanceM: l.distance_m ?? undefined,
    intensity: l.intensity ?? undefined,
    rpe: l.rpe ?? undefined,
    source: l.source,
  }));
  const loggedBySession = Object.fromEntries(
    (logsRes.data ?? [])
      .filter((l) => l.planned_session_id && l.source === "tap")
      .map((l) => [l.planned_session_id as string, { durationMin: l.duration_min, distanceM: l.distance_m, intensity: l.intensity }]),
  );
  const sportNames = Object.fromEntries((sportsRes.data ?? []).map((s) => [s.id, s.name]));

  const { byDay, derivedFrom } = adjustmentsOfWeek((adjustRes.data ?? []) as StoredRow[]);
  const model = buildTodayModel({
    weekStart, today, goal: profile.weekly_minutes_goal, sessions, logs, sportNames, adjustments: byDay, derivedFrom, loggedBySession,
  });
  return (
    <TodayView
      model={model}
      dateLabel={longDateEs(today)}
      account={<AccountMenu name={profile.display_name ?? user.email ?? ""} />}
    />
  );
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
