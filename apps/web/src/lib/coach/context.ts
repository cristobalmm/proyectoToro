import "server-only";
// Datos del coach (ADR 0023): el resumen de la semana que va en el prompt y las tools de lectura.
// Todo con el cliente del usuario (RLS) y los cálculos de @coach/core. Nunca se envían el peso ni títulos del calendario.
import {
  achievements,
  addDays,
  effectiveTargetDays,
  isValidLog,
  weekStartOf,
  weeklyProgress,
  type SessionLog,
} from "@coach/core";
import type { ToolHandler } from "@coach/agent";
import { achievementsView } from "@/lib/achievements-text";
import { ACHIEVEMENT_COLUMNS, toFullLog, type LogRow } from "@/lib/plan/achievements-input";
import { todayIn } from "@/lib/plan/dates";
import { parseReasons, whyLines } from "@/lib/plan/reason-text";
import type { createClient } from "@/lib/supabase/server";
import { fetchAll, type FetchPage } from "@/lib/supabase/fetch-all";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const STATUS: Record<string, string> = { pending: "pendiente", done: "hecha", skipped: "no la hice", moved: "movida" };
const INTENSITY: Record<string, string> = { easy: "suave", moderate: "moderada", hard: "exigente" };

export type CoachData = {
  name: string | null;
  today: string;
  context: unknown;
  handlers: Record<string, ToolHandler>;
};

/** null si falta lo esencial (perfil o plan): el chat responde que no pudo leer tu semana. */
export async function loadCoachData(supabase: Supabase, userId: string): Promise<CoachData | null> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, timezone, target_days_per_week")
    // Además de RLS: siempre filtrar por el usuario (defensa extra si una política futura abre lecturas).
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return null;
  const today = todayIn(profile.timezone);
  const weekStart = weekStartOf(today);

  const [planRes, logsRes, sportsRes, adjustRes] = await Promise.all([
    supabase
      .from("weekly_plans")
      .select("target_days_adjust, planned_sessions(id, date, sport_id, duration_min, intensity, status, reasons, alt_sport_id, alt_duration_min, edited_by_user)")
      .eq("user_id", userId)
      .eq("week_start", weekStart)
      .eq("is_current", true)
      .maybeSingle(),
    supabase.from("session_logs").select("date, sport_id, duration_min").eq("user_id", userId).gte("date", weekStart).lte("date", today),
    supabase.from("sports").select("id, name"),
    supabase
      .from("weekly_plans")
      .select("week_start, target_days_adjust")
      .eq("user_id", userId)
      .eq("is_current", true)
      .neq("target_days_adjust", 0),
  ]);
  if (planRes.error || logsRes.error || sportsRes.error) return null;
  if (adjustRes.error) console.error("[coach] metas por semana", adjustRes.error);

  const names = Object.fromEntries((sportsRes.data ?? []).map((s) => [s.id as string, s.name as string]));
  const name = (id: string) => names[id] ?? id;
  const base = effectiveTargetDays(profile.target_days_per_week ?? 3, 0);
  const weekTargets = Object.fromEntries(
    (adjustRes.data ?? []).map((w) => [w.week_start as string, effectiveTargetDays(base, w.target_days_adjust as number)]),
  );
  const target = weekTargets[weekStart] ?? base;
  type Row = {
    id: string; date: string; sport_id: string; duration_min: number; intensity: string; status: string;
    reasons: unknown; alt_sport_id: string | null; alt_duration_min: number | null; edited_by_user: boolean;
  };
  const sessions = ((planRes.data?.planned_sessions ?? []) as Row[]).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // Mismo criterio que Hoy y Progreso (isValidLog).
  const days = new Set(
    (logsRes.data ?? []).filter((l) => isValidLog({ durationMin: l.duration_min as number })).map((l) => l.date as string),
  );

  const context = {
    hoy: today,
    semana: { desde: weekStart, hasta: addDays(weekStart, 6), metaDias: target, diasEntrenados: days.size },
    plan: sessions.length
      ? sessions.map((s) => ({
          fecha: s.date,
          deporte: name(s.sport_id),
          minutos: s.duration_min,
          intensidad: INTENSITY[s.intensity] ?? s.intensity,
          estado: STATUS[s.status] ?? s.status,
          ...(s.alt_sport_id ? { planB: `${name(s.alt_sport_id)} ${s.alt_duration_min ?? ""} min`.trim() } : {}),
        }))
      : "sin plan esta semana",
    registrosEstaSemana: (logsRes.data ?? []).map((l) => ({ fecha: l.date, deporte: name(l.sport_id as string), minutos: l.duration_min })),
  };

  // Historial completo, solo si una tool lo pide (cuesta más leerlo).
  let history: { logs: SessionLog[]; complete: boolean } | null = null;
  const loadHistory = async () => {
    if (history) return history;
    const all = await fetchAll<LogRow>(
      (from, to, withCount) =>
        supabase
          .from("session_logs")
          .select(ACHIEVEMENT_COLUMNS, withCount ? { count: "exact" } : undefined)
          .eq("user_id", userId)
          .lte("date", today)
          .order("date", { ascending: false })
          .order("id")
          .range(from, to) as unknown as PromiseLike<FetchPage<LogRow>>,
      5000,
      { key: (r) => r.id, stopIfOver: true },
    );
    if (all.error) throw new Error("history");
    history = { logs: all.rows.map(toFullLog), complete: all.complete };
    return history;
  };

  const handlers: Record<string, ToolHandler> = {
    get_day: async (args) => {
      const date = typeof args.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : "";
      if (!date || date < weekStart || date > addDays(weekStart, 6)) return { forModel: { error: "Solo puedo ver los días de esta semana." } };
      const list = sessions.filter((s) => s.date === date);
      return {
        forModel: list.length
          ? list.map((s) => ({
              deporte: name(s.sport_id),
              minutos: s.duration_min,
              intensidad: INTENSITY[s.intensity] ?? s.intensity,
              estado: STATUS[s.status] ?? s.status,
              porQue: whyLines(parseReasons(s.reasons), s.edited_by_user, name),
            }))
          : { sesiones: "ninguna ese día (descanso o sin plan)" },
      };
    },
    get_progress: async () => {
      const h = await loadHistory();
      const a = achievements({ logs: h.logs, today, targetDays: base, weekTargets, historyComplete: h.complete });
      const v = achievementsView(a, !h.complete);
      return {
        forModel: {
          rachaSemanas: a.currentStreak,
          siguientes: v.next.map((n) => `${n.title}: ${n.progress}`),
          conseguidosRecientes: v.earned.slice(0, 5).map((e) => `${e.title} (${e.date})`),
          records: v.records.map((r) => `${r.title}: ${r.value}. ${r.detail}`),
          ...(v.partial ? { aviso: "Historial muy largo: sin acumulados ni récords." } : {}),
        },
      };
    },
    get_history: async (args) => {
      const n = Math.max(1, Math.min(8, Math.trunc(Number(args.weeks) || 4)));
      const h = await loadHistory();
      const weeks = weeklyProgress(h.logs, today, base, n + 1).filter((w) => !w.inProgress).slice(-n);
      return {
        forModel: weeks.map((w) => ({
          semana: w.weekStart,
          dias: w.activeDays,
          meta: w.target,
          cumplida: w.met,
          minutos: w.minutes,
          ...(w.beforeStart ? { nota: "antes de empezar a usar la app" } : {}),
        })),
      };
    },
  };

  return { name: (profile.display_name as string | null) ?? null, today, context, handlers };
}
