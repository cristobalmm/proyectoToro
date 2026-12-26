import "server-only";
// Datos del coach (ADR 0023): el resumen de la semana que va en el prompt y las tools de lectura.
// Todo con el cliente del usuario (RLS) y los cálculos de @coach/core. Nunca se envían el peso ni títulos del calendario.
import {
  achievements,
  addDays,
  effectiveTargetDays,
  firstWeekTargetDays,
  isValidLog,
  weekStartOf,
  weekTargetsOf,
  validTargetDays,
  weeklyProgress,
  unmarkedSessions,
  type SessionLog,
  type SessionStatus,
} from "@coach/core";
import type { ToolHandler } from "@coach/agent";
import { achievementsView } from "@/lib/achievements-text";
import { ACHIEVEMENT_COLUMNS, toFullLog, type LogRow } from "@/lib/plan/achievements-input";
import { proposeLogSession } from "@/lib/coach/log-proposal";
import { proposePlanChange, type PlanEvaluation } from "@/lib/coach/plan-proposal";
import { planEdit } from "@/lib/plan/edit-flow";
import type { EditRequest } from "@/lib/plan/edit-request";
import { loadWeek } from "@/lib/plan/plan-service";
import { createAdminClient } from "@/lib/supabase/admin";
import { proposalLimiter, proposeDayContext } from "@/lib/coach/proposals";
import { startedOnOf, todayIn, weekdayNameEs } from "@/lib/plan/dates";
import { adjustmentLabel, adjustmentsOfWeek, type StoredRow } from "@/lib/plan/day-adjust";
import { routineOf, weekdaysOf } from "@/lib/plan/routine";
import { canStretchSession, parseReasons, whyLines } from "@/lib/plan/reason-text";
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
/**
 * `userSaid`: los mensajes de la persona en esta conversación. Las tools de propuesta revisan que los minutos y las
 * distancias salgan de ahí (no del plan ni de la imaginación del modelo).
 */
export async function loadCoachData(supabase: Supabase, userId: string, userSaid: string[]): Promise<CoachData | null> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, timezone, target_days_per_week, setup_completed_at")
    // Además de RLS: siempre filtrar por el usuario (defensa extra si una política futura abre lecturas).
    .eq("id", userId)
    .maybeSingle();
  if (!profile) return null;
  const today = todayIn(profile.timezone);
  const weekStart = weekStartOf(today);

  const prevStart = addDays(weekStart, -7);
  const [planRes, logsRes, sportsRes, adjustRes, overridesRes, prevPlanRes, routineRes] = await Promise.all([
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
    // Ajustes de días de esta semana (ADR 0014), igual que Inicio: el coach los ve y propone sobre ellos.
    supabase
      .from("context_overrides")
      .select("date_from, date_to, anchor_date, away, available_facilities, load, no_training")
      .eq("user_id", userId)
      .eq("source", "tap")
      .gte("date_to", weekStart)
      .lte("date_to", addDays(weekStart, 6))
      .order("created_at")
      .order("id"),
    // La semana anterior: todavía se puede registrar (ADR 0035).
    supabase
      .from("weekly_plans")
      .select("planned_sessions(id, date, sport_id, duration_min, intensity, status, reasons, alt_sport_id, alt_duration_min, edited_by_user)")
      .eq("user_id", userId)
      .eq("week_start", prevStart)
      .eq("is_current", true)
      .maybeSingle(),
    // Plan fijo (ADR 0047): cuenta en la meta de la primera semana.
    supabase.from("routine_sessions").select("weekday, sport_id, part").eq("user_id", userId),
  ]);
  if (planRes.error || logsRes.error || sportsRes.error) return null;
  // Sin los ajustes actuales, una propuesta podría decir mal qué reemplaza: el chat sigue, pero sin proponer.
  if (overridesRes.error) console.error("[coach] ajustes de días", overridesRes.error);
  if (prevPlanRes.error) console.error("[coach] semana anterior", prevPlanRes.error);
  if (adjustRes.error) console.error("[coach] metas por semana", adjustRes.error);

  const names = Object.fromEntries((sportsRes.data ?? []).map((s) => [s.id as string, s.name as string]));
  const name = (id: string) => names[id] ?? id;
  const base = effectiveTargetDays(profile.target_days_per_week ?? 3, 0);
  const fixedWeekdays = weekdaysOf(routineOf(routineRes));
  const weekTargets = weekTargetsOf(
    base,
    startedOnOf(profile),
    (adjustRes.data ?? []).map((w) => ({ weekStart: w.week_start as string, adjust: w.target_days_adjust as number })),
    fixedWeekdays,
  );
  const target = weekTargets[weekStart] ?? base;
  const startedOn = startedOnOf(profile);
  const adjusted = (adjustRes.data ?? []).some((w) => w.week_start === weekStart);
  const startedLate = startedOn !== null && weekStartOf(startedOn) === weekStart && firstWeekTargetDays(base, startedOn, fixedWeekdays) !== base;
  const goalReason = [
    ...(startedLate ? ["empezaste a usar la app con la semana ya partida"] : []),
    ...(adjusted ? ["quitaste o agregaste días esta semana"] : []),
  ].join(" y ");
  type Row = {
    id: string; date: string; sport_id: string; duration_min: number; intensity: string; status: string;
    reasons: unknown; alt_sport_id: string | null; alt_duration_min: number | null; edited_by_user: boolean;
  };
  const sessions = ((planRes.data?.planned_sessions ?? []) as Row[]).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const lastWeek = ((prevPlanRes.data?.planned_sessions ?? []) as Row[]).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const unmarked = unmarkedSessions(
    [...lastWeek, ...sessions].map((s) => ({ ...s, status: s.status as SessionStatus })),
    today,
  );
  // Mismo criterio que Hoy y Progreso (isValidLog).
  const days = new Set(
    (logsRes.data ?? []).filter((l) => isValidLog({ durationMin: l.duration_min as number })).map((l) => l.date as string),
  );

  const { byDay: current, derivedFrom } = adjustmentsOfWeek((overridesRes.data ?? []) as StoredRow[]);
  const dayAdjustment = (d: string) =>
    current[d] ? adjustmentLabel(current[d]) : derivedFrom[d] ? `Carga normal (víspera del ${weekdayNameEs(derivedFrom[d])})` : null;
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const context = {
    hoy: today,
    semana: {
      desde: weekStart,
      hasta: addDays(weekStart, 6),
      metaDias: target,
      // Para que el coach pueda explicar por qué la meta de esta semana no es la de Ajustes.
      ...(target !== base ? { metaHabitual: base, motivoMeta: goalReason } : {}),
      diasEntrenados: days.size,
      // Para que el modelo no se equivoque al pasar de "el jueves" a una fecha.
      dias: week.map((d) => {
        const ajuste = dayAdjustment(d);
        return { fecha: d, dia: weekdayNameEs(d), ...(ajuste ? { ajuste } : {}) };
      }),
    },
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
    // De esta semana y la pasada: no se sabe si las hizo (no son faltas). Se pueden registrar.
    ...(unmarked.length
      ? { sinMarcar: unmarked.slice(0, 5).map((s) => ({ fecha: s.date, dia: weekdayNameEs(s.date), deporte: name(s.sport_id), minutos: s.duration_min })) }
      : {}),
    semanaPasada: { desde: prevStart, hasta: addDays(prevStart, 6) },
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

  const limit = proposalLimiter();
  // Prueba de un cambio al plan con el mismo flujo que Editar (solo lectura: no guarda). loadWeek lee con el cliente
  // admin (service role: salta RLS), igual que editPlan, filtrando por el userId del usuario autenticado en la ruta.
  // El plan ya se puso al día en la ruta (ensureWeekPlan), así que la prueba es sobre el mismo plan que verá editPlan.
  const editWeeks = new Map<string, ReturnType<typeof loadWeek>>();
  const evaluate = async (req: EditRequest): Promise<PlanEvaluation> => {
    // Registrar algo de la semana pasada se prueba sobre el plan de esa semana (ADR 0035); lo demás, sobre el vigente.
    const monday = req.kind === "add" && req.done && weekStartOf(req.session.date) === prevStart ? prevStart : weekStart;
    const reading = editWeeks.get(monday) ?? loadWeek(createAdminClient(), userId, today, monday);
    editWeeks.set(monday, reading);
    const w = await reading;
    const planId = w.plan?.id ?? null;
    return { planId, result: planEdit({ ...w, planId }, req, [], planId) };
  };
  const handlers: Record<string, ToolHandler> = {
    get_day: async (args) => {
      const date = typeof args.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : "";
      if (!date || date < prevStart || date > addDays(weekStart, 6)) return { forModel: { error: "Solo puedo ver los días de esta semana y la pasada." } };
      const list = [...lastWeek, ...sessions].filter((s) => s.date === date);
      return {
        forModel: list.length
          ? list.map((s) => ({
              deporte: name(s.sport_id),
              minutos: s.duration_min,
              intensidad: INTENSITY[s.intensity] ?? s.intensity,
              estado: STATUS[s.status] ?? s.status,
              porQue: whyLines(parseReasons(s.reasons), s.edited_by_user, name, canStretchSession(s, today), s.sport_id),
            }))
          : { sesiones: "ninguna ese día (descanso o sin plan)" },
      };
    },
    propose_day_context: async (args) =>
      overridesRes.error
        ? { forModel: { error: "No pude leer los ajustes de días: no puedo proponer cambios ahora. Que lo haga en Inicio tocando el día." } }
        : limit(proposeDayContext(args, { today, current, derivedFrom })),
    propose_log_session: async (args) => limit(await proposeLogSession(args, { today, sessions: [...lastWeek, ...sessions], names, evaluate, userSaid })),
    propose_plan_change: async (args) => limit(await proposePlanChange(args, { today, sessions, names, evaluate, userSaid })),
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
      const goalOf = (ws: string) => weekTargets[ws] ?? base;
      const weeks = weeklyProgress(h.logs, today, base, n + 1).filter((w) => !w.inProgress).slice(-n);
      return {
        forModel: weeks.map((w) => ({
          semana: w.weekStart,
          dias: w.activeDays,
          // La meta propia de cada semana, igual que la racha y los logros.
          meta: goalOf(w.weekStart),
          cumplida: validTargetDays(goalOf(w.weekStart)) && w.activeDays >= goalOf(w.weekStart),
          minutos: w.minutes,
          ...(w.beforeStart ? { nota: "antes de empezar a usar la app" } : {}),
        })),
      };
    },
  };

  return { name: (profile.display_name as string | null) ?? null, today, context, handlers };
}
