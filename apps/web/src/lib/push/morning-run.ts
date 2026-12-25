import "server-only";
// La tarea de la mañana (ADR 0024, 4c): por cada persona con avisos, deja listo el plan de hoy y manda UN aviso.
import { addDays, weekStartOf } from "@coach/core";
import { syncCalendars } from "@/lib/calendar/sync";
import { todayIn } from "@/lib/plan/dates";
import { ensureWeekPlan } from "@/lib/plan/plan-service";
import { createAdminClient } from "@/lib/supabase/admin";
import { morningMessage, type MorningSession, type PlanChange } from "./morning";
import { sendPush } from "./send";

export interface MorningSummary {
  users: number;
  notified: number;
  /** Sin nada que decir, ya avisadas hoy o sin configurar. */
  skipped: number;
  /** Falló algo, o se intentó avisar y ningún dispositivo lo recibió (ese día queda sin aviso). */
  failed: number;
  /** No alcanzaron dentro del tiempo de la tarea. */
  deferred: number;
}

/** Tope de personas por corrida: cada una toma ~1–3 s (calendario, plan, envío). */
const MAX_USERS = 60;
/** Personas a la vez. */
const CONCURRENCY = 3;
/** No se empieza una persona nueva después de esto (la función tiene 60 s: ver maxDuration en la ruta). */
const BUDGET_MS = 45_000;

type Admin = ReturnType<typeof createAdminClient>;

export async function runMorning(): Promise<MorningSummary> {
  const started = Date.now();
  const admin = createAdminClient();
  const [subsRes, sportsRes] = await Promise.all([
    admin.from("push_subscriptions").select("user_id").order("user_id").limit(MAX_USERS * 5),
    admin.from("sports").select("id, name"),
  ]);
  if (subsRes.error) throw subsRes.error;
  if (sportsRes.error) throw sportsRes.error;
  const sportNames = new Map((sportsRes.data ?? []).map((s) => [s.id as string, s.name as string]));
  const userIds = [...new Set((subsRes.data ?? []).map((s) => s.user_id as string))].slice(0, MAX_USERS);
  const summary: MorningSummary = { users: userIds.length, notified: 0, skipped: 0, failed: 0, deferred: 0 };

  let next = 0;
  const worker = async () => {
    while (next < userIds.length) {
      const userId = userIds[next++];
      if (Date.now() - started > BUDGET_MS) {
        summary.deferred++;
        continue;
      }
      try {
        const result = await morningFor(admin, userId, sportNames);
        summary[result === "sent" ? "notified" : result]++;
      } catch (e) {
        summary.failed++;
        // Sin datos personales en el registro: solo el error.
        console.error("[morning] persona falló", e instanceof Error ? e.message : e);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return summary;
}

/** Deportes sin marcar de ese día (puede ser de la semana anterior). No es crítico: si falla, no se pregunta. */
async function unmarkedOn(admin: Admin, userId: string, date: string, sportNames: Map<string, string>): Promise<string[]> {
  const { data, error } = await admin
    .from("weekly_plans")
    .select("planned_sessions(date, sport_id, status)")
    .eq("user_id", userId)
    .eq("week_start", weekStartOf(date))
    .eq("is_current", true)
    .maybeSingle();
  if (error) console.error("[morning] sesiones de ayer", error.message);
  return (data?.planned_sessions ?? [])
    .filter((s) => s.date === date && s.status === "pending")
    .map((s) => sportNames.get(s.sport_id as string) ?? (s.sport_id as string));
}

/** "sent": al menos un dispositivo lo recibió. */
async function morningFor(admin: Admin, userId: string, sportNames: Map<string, string>): Promise<"sent" | "skipped" | "failed"> {
  const { data: profile, error } = await admin
    .from("profiles")
    .select("timezone, setup_completed_at, morning_sent_on")
    .eq("id", userId)
    .single();
  if (error) throw error;
  if (!profile.setup_completed_at) return "skipped"; // sin configurar no hay plan
  const tz = (profile.timezone as string | null) || "America/Santiago";
  const today = todayIn(tz);
  if (profile.morning_sent_on === today) return "skipped"; // ya se avisó hoy (la tarea corrió dos veces)

  // Igual que la pantalla Hoy: primero el calendario (si falla, se sigue con lo último), después el plan.
  await syncCalendars(userId, today, tz).catch((e) => console.error("[morning] calendario", e instanceof Error ? e.message : e));
  // Solo cuenta lo que hizo ESTA llamada: lo que cambiaste tú en la app ya lo viste.
  const outcome = await ensureWeekPlan(userId, today);
  const change: PlanChange = outcome === "created" ? "new_week" : outcome;

  const { data: plan, error: planError } = await admin
    .from("weekly_plans")
    .select("planned_sessions(date, sport_id, duration_min, intensity, status)")
    .eq("user_id", userId)
    .eq("week_start", weekStartOf(today))
    .eq("is_current", true)
    .maybeSingle();
  if (planError) throw planError;
  if (!plan) return "skipped";
  const todays = (plan.planned_sessions ?? []).filter((s) => s.date === today);
  const pending: MorningSession[] = todays
    .filter((s) => s.status === "pending")
    .map((s) => ({
      sportName: sportNames.get(s.sport_id as string) ?? (s.sport_id as string),
      durationMin: s.duration_min as number,
      intensity: s.intensity as MorningSession["intensity"],
    }))
    .sort((a, b) => a.sportName.localeCompare(b.sportName, "es"));
  const payload = morningMessage(change, {
    pending,
    resolvedToday: todays.some((s) => s.status !== "pending"),
    unmarkedYesterday: await unmarkedOn(admin, userId, addDays(today, -1), sportNames),
  });
  if (!payload) return "skipped";

  // Se marca antes de enviar y solo si nadie lo marcó hoy: si la tarea corre dos veces a la vez, avisa una sola.
  const { data: claimed, error: claimError } = await admin
    .from("profiles")
    .update({ morning_sent_on: today })
    .eq("id", userId)
    .or(`morning_sent_on.is.null,morning_sent_on.neq.${today}`)
    .select("id");
  if (claimError) throw claimError;
  if (!claimed?.length) return "skipped";

  const { data: devices, error: devError } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(5);
  if (devError) throw devError;
  const results = await Promise.all((devices ?? []).map((d) => sendPush(d, payload)));
  const gone = (devices ?? []).filter((_, i) => results[i] === "gone").map((d) => d.id);
  if (gone.length) {
    const { error: goneError } = await admin.from("push_subscriptions").delete().in("id", gone);
    if (goneError) console.error("[morning] borrar suscripciones vencidas", goneError.message);
  }
  return results.includes("ok") ? "sent" : "failed";
}
