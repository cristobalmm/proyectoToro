// Logros (fase 3a, ADR 0022): constancia, acumulados y récords personales. Determinísticos y calculados siempre desde
// el historial (no se guardan): si corriges o borras un registro, el logro cambia. Puro.
import { addDays, weekStartOf } from "./dates";
import { bestWeights, type GymRow } from "./gym";
import { consistencyStreak, elevationOf, isValidLog, runSpeed, swimPace, validDistance, validTargetDays } from "./metrics";
import { comparableRoute, routeKey } from "./routes";
import type { ISODate, SessionLog } from "./types";

export const ACHIEVEMENTS = {
  STREAK_WEEKS: [2, 4, 8, 12, 26, 52],
  TOTAL_HOURS: [10, 25, 50, 100, 250, 500, 1000],
  SWIM_KM: [5, 10, 25, 50, 100, 250],
  RUN_KM: [10, 50, 100, 250, 500, 1000],
  HIKE_ELEVATION_M: [1000, 5000, 10000, 25000, 50000],
  /** Tenis, fútbol y fuerza no tienen una medida común (distancia, desnivel): cuentan sesiones (ADR 0041). */
  SPORT_SESSIONS: [5, 10, 25, 50, 100, 200],
  /** Récord de ritmo solo entre sesiones de al menos esta distancia (comparables). */
  SWIM_RECORD_MIN_M: 1000,
  RUN_RECORD_MIN_M: 3000,
} as const;

export type SessionSport = "tennis" | "football" | "strength";
const SESSION_SPORTS: Record<SessionSport, readonly string[]> = { tennis: ["tennis"], football: ["football"], strength: ["gym", "bodyweight"] };

export type Milestone =
  | { kind: "streak"; weeks: number }
  | { kind: "hours"; hours: number }
  | { kind: "distance"; sportId: "swimming" | "running"; km: number }
  | { kind: "elevation"; meters: number }
  /** "strength": gimnasio o peso corporal. */
  | { kind: "sessions"; sport: SessionSport; count: number };

export interface EarnedMilestone {
  milestone: Milestone;
  date: ISODate;
  logId?: string;
}
export type NextMilestone = { milestone: Milestone; current: number; target: number; remaining: number };

export type PersonalRecord =
  /** `count` = sesiones comparables (≥ distancia mínima); previous null = ninguna anterior (puede haber posteriores). */
  | { kind: "swim_pace"; secPer100m: number; distanceM: number; date: ISODate; logId?: string; previousSecPer100m: number | null; count: number }
  | { kind: "run_pace"; secPerKm: number; distanceM: number; date: ISODate; logId?: string; previousSecPerKm: number | null; count: number }
  /** `assumed`: a alguna de las salidas le falta distancia o desnivel, así que la ruta no se pudo comparar del todo. */
  | { kind: "route_time"; route: string; durationMin: number; date: ISODate; logId?: string; previousMin: number; times: number; assumed: boolean }
  /** `days` = días distintos en que hiciste ese ejercicio con kg. */
  | { kind: "gym_weight"; exercise: string; kg: number; date: ISODate; days: number };

export interface Achievements {
  earned: EarnedMilestone[];
  next: NextMilestone[];
  records: PersonalRecord[];
  currentStreak: number;
}

/** Orden de las familias de hitos y valor dentro de cada una. */
function rankOf(m: Milestone): { family: number; value: number } {
  switch (m.kind) {
    case "streak":
      return { family: 0, value: m.weeks };
    case "hours":
      return { family: 1, value: m.hours };
    case "distance":
      return { family: m.sportId === "swimming" ? 2 : 3, value: m.km };
    case "elevation":
      return { family: 4, value: m.meters };
    case "sessions":
      return { family: 5 + Object.keys(SESSION_SPORTS).indexOf(m.sport), value: m.count };
  }
}
// Con un pequeño margen: 0,1 × 30 = 3,0000000000000004 no debe convertirse en 3,1.
const floor1 = (x: number) => Math.floor(x * 10 + 1e-9) / 10;
const ceil1 = (x: number) => Math.ceil(x * 10 - 1e-9) / 10;
const withId = (l: SessionLog) => (l.id !== undefined ? { logId: l.id } : {});

export function achievements(input: {
  logs: SessionLog[];
  today: ISODate;
  targetDays: number;
  weekTargets?: Partial<Record<ISODate, number>>;
  gymRows?: (GymRow & { date: ISODate })[];
  historyComplete?: boolean;
}): Achievements {
  const { today, targetDays, weekTargets } = input;
  const complete = input.historyComplete !== false;
  // Orden estable por fecha (los empates conservan el orden de entrada).
  const logs = input.logs
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => isValidLog(l) && l.date <= today)
    .sort((a, b) => (a.l.date < b.l.date ? -1 : a.l.date > b.l.date ? 1 : a.i - b.i))
    .map(({ l }) => l);

  const earned: EarnedMilestone[] = [];
  const next: NextMilestone[] = [];
  const currentStreak = consistencyStreak(logs, today, targetDays, 520, weekTargets);

  // ── Constancia. Días distintos por semana, una sola pasada (O(registros + semanas)).
  // Con historial cortado no se dan hitos de racha: la primera semana cargada puede venir partida y las fechas
  // quedarían mal; solo se ofrece el siguiente a partir de la racha actual.
  const earnedStreak = new Set<number>();
  if (complete && logs.length > 0) {
    const days = new Map<ISODate, { date: ISODate; log: SessionLog }[]>(); // semana → primer registro de cada día
    for (const l of logs) {
      const ws = weekStartOf(l.date);
      const list = days.get(ws) ?? [];
      if (list.length === 0 || list[list.length - 1]!.date !== l.date) list.push({ date: l.date, log: l });
      days.set(ws, list);
    }
    let streak = 0;
    const current = weekStartOf(today);
    // Semanas sin registros rompen la racha: se recorren desde la primera hasta la actual (a lo más ~10 años).
    for (let ws = weekStartOf(logs[0]!.date); ws <= current; ws = addDays(ws, 7)) {
      const target = weekTargets?.[ws] ?? targetDays;
      const list = days.get(ws) ?? [];
      const metDay = validTargetDays(target) && list.length >= target ? list[target - 1]! : null;
      if (!metDay) {
        if (ws !== current) streak = 0; // la semana en curso sin cumplir todavía no rompe nada
        continue;
      }
      streak++;
      const hit = ACHIEVEMENTS.STREAK_WEEKS.find((w) => w === streak && !earnedStreak.has(w));
      if (hit === undefined) continue;
      earnedStreak.add(hit);
      earned.push({ milestone: { kind: "streak", weeks: hit }, date: metDay.date, ...withId(metDay.log) });
    }
  }
  const nextStreak = ACHIEVEMENTS.STREAK_WEEKS.find((w) => w > currentStreak && !earnedStreak.has(w));
  if (nextStreak !== undefined) {
    next.push({ milestone: { kind: "streak", weeks: nextStreak }, current: currentStreak, target: nextStreak, remaining: nextStreak - currentStreak });
  }

  // ── Acumulados (solo con historial completo: con uno cortado quedarían cortos).
  if (complete) {
    const cumulative = (
      amount: (l: SessionLog) => number,
      thresholds: readonly number[],
      make: (v: number) => Milestone,
      scale: number,
      round: "km" | "m",
      always: boolean,
    ) => {
      let total = 0;
      let any = false;
      for (const l of logs) {
        const a = amount(l);
        if (a <= 0) continue;
        any = true;
        const before = total;
        total += a;
        for (const t of thresholds) if (before < t * scale && total >= t * scale) earned.push({ milestone: make(t), date: l.date, ...withId(l) });
      }
      if (!any && !always) return;
      const t = thresholds.find((x) => total < x * scale);
      if (t === undefined) return;
      const cur = total / scale;
      next.push({
        milestone: make(t),
        current: round === "m" ? Math.floor(cur) : floor1(cur),
        target: t,
        remaining: round === "m" ? Math.ceil(t - cur) : ceil1(t - cur),
      });
    };
    cumulative((l) => l.durationMin, ACHIEVEMENTS.TOTAL_HOURS, (h) => ({ kind: "hours", hours: h }), 60, "km", true);
    cumulative((l) => (l.sportId === "swimming" ? validDistance(l) : 0), ACHIEVEMENTS.SWIM_KM, (km) => ({ kind: "distance", sportId: "swimming", km }), 1000, "km", false);
    cumulative((l) => (l.sportId === "running" ? validDistance(l) : 0), ACHIEVEMENTS.RUN_KM, (km) => ({ kind: "distance", sportId: "running", km }), 1000, "km", false);
    cumulative((l) => elevationOf(l) ?? 0, ACHIEVEMENTS.HIKE_ELEVATION_M, (m) => ({ kind: "elevation", meters: m }), 1, "m", false);
    for (const [sport, ids] of Object.entries(SESSION_SPORTS) as [SessionSport, readonly string[]][]) {
      cumulative((l) => (ids.includes(l.sportId) ? 1 : 0), ACHIEVEMENTS.SPORT_SESSIONS, (count) => ({ kind: "sessions", sport, count }), 1, "m", false);
    }
  }
  earned.sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : rankOf(a.milestone).family - rankOf(b.milestone).family || rankOf(a.milestone).value - rankOf(b.milestone).value,
  );

  // ── Récords personales.
  const records: PersonalRecord[] = [];
  if (complete) {
    // Ritmo: el mejor entre sesiones comparables (distancia mínima); "antes" = mejor de fechas anteriores.
    const pace = (sportId: "swimming" | "running", minM: number, secOf: (l: SessionLog) => number | null) => {
      const cands = logs
        .filter((l) => l.sportId === sportId && (l.distanceM ?? 0) >= minM && validDistance(l) > 0)
        .map((l) => ({ l, sec: secOf(l) }))
        .filter((x): x is { l: SessionLog; sec: number } => x.sec !== null);
      if (cands.length === 0) return null;
      const best = cands.reduce((a, b) => (b.sec < a.sec ? b : a)); // empate: el más antiguo (ya ordenado)
      const before = cands.filter((x) => x.l.date < best.l.date);
      const prev = before.length ? Math.round(Math.min(...before.map((x) => x.sec))) : null;
      return { best, prev, count: cands.length };
    };
    const swim = pace("swimming", ACHIEVEMENTS.SWIM_RECORD_MIN_M, (l) => swimPace(l.distanceM!, l.durationMin)?.secPer100m ?? null);
    if (swim) {
      records.push({
        kind: "swim_pace",
        secPer100m: Math.round(swim.best.sec),
        distanceM: swim.best.l.distanceM!,
        date: swim.best.l.date,
        ...withId(swim.best.l),
        previousSecPer100m: swim.prev,
        count: swim.count,
      });
    }
    const run = pace("running", ACHIEVEMENTS.RUN_RECORD_MIN_M, (l) => runSpeed(l.distanceM!, l.durationMin)?.secPerKm ?? null);
    if (run) {
      records.push({
        kind: "run_pace",
        secPerKm: Math.round(run.best.sec),
        distanceM: run.best.l.distanceM!,
        date: run.best.l.date,
        ...withId(run.best.l),
        previousSecPerKm: run.prev,
        count: run.count,
      });
    }

    // Cerro: el mejor tiempo, solo si mejoraste frente a una salida anterior comparable (ADR 0020).
    const byRoute = new Map<string, SessionLog[]>();
    for (const l of logs) {
      if (l.sportId !== "hiking" || !l.routeName) continue;
      const k = routeKey(l.routeName);
      if (k === "") continue;
      byRoute.set(k, [...(byRoute.get(k) ?? []), l]);
    }
    const metrics = (l: SessionLog) => ({
      ...(validDistance(l) > 0 ? { distanceM: l.distanceM! } : {}),
      ...(elevationOf(l) !== null ? { elevationGainM: l.elevationGainM! } : {}),
    });
    const routes: PersonalRecord[] = [];
    for (const list of byRoute.values()) {
      if (list.length < 2) continue;
      const best = list.reduce((a, b) => (b.durationMin < a.durationMin ? b : a));
      const before = list
        .filter((l) => l.date < best.date)
        .map((l) => ({ l, c: comparableRoute(metrics(l), metrics(best)) }))
        .filter((x) => x.c.comparable);
      if (before.length === 0) continue;
      const prevBest = before.reduce((a, b) => (b.l.durationMin < a.l.durationMin ? b : a));
      const prev = prevBest.l.durationMin;
      if (prev <= best.durationMin) continue;
      routes.push({
        kind: "route_time",
        route: list[list.length - 1]!.routeName!.trim(),
        durationMin: best.durationMin,
        date: best.date,
        ...withId(best),
        previousMin: prev,
        times: list.length,
        assumed: prevBest.c.assumed,
      });
    }
    routes.sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : 0));
    records.push(...routes);

    const gym = (input.gymRows ?? []).filter((r) => r.date <= today);
    const gymDays = new Map<string, Set<ISODate>>();
    for (const r of gym) {
      if (r.kg === null || !(r.kg > 0)) continue;
      const k = routeKey(r.exercise);
      gymDays.set(k, (gymDays.get(k) ?? new Set()).add(r.date));
    }
    for (const b of bestWeights(gym)) {
      records.push({ kind: "gym_weight", exercise: b.exercise, kg: b.kg, date: b.date, days: gymDays.get(b.key)?.size ?? 1 });
    }
  }

  return { earned, next, records, currentStreak };
}

/**
 * Lo que logró un registro, para destacarlo en su tarjeta: los hitos que cruzó y los récords vigentes en que mejoró
 * (un ritmo sin marca anterior no es récord; los pesos del gimnasio ya salen en su tarjeta).
 */
export function achievementsOfLog(a: Achievements, logId: string): { milestones: Milestone[]; records: PersonalRecord[] } {
  if (logId === "") return { milestones: [], records: [] };
  return {
    milestones: a.earned.filter((e) => e.logId === logId).map((e) => e.milestone),
    records: a.records.filter((r) => {
      if (r.kind === "gym_weight" || r.logId !== logId) return false;
      if (r.kind === "swim_pace") return r.previousSecPer100m !== null;
      if (r.kind === "run_pace") return r.previousSecPerKm !== null;
      return true;
    }),
  };
}
