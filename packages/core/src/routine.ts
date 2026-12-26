// Plan fijo (ADR 0047): la persona ya tiene sus días y deportes; el motor los respeta y solo busca dónde poner lo que
// no se hizo. Puro: sin I/O.
import type { BusyBlock } from "./calendar";
import { addDays, datesOfWeek, isIsoDate, weekdayOf } from "./dates";
import {
  counts,
  durationOn,
  effectiveIntensity,
  FIXED_DURATION_SPORTS,
  generatePlanV2,
  hasTimeOn,
  loggedHardDates,
  PLAN_V2,
  planBFor,
  prevHardOf,
  roomOn,
  spikeCap,
  type GeneratePlanV2Input,
  type GeneratePlanV2Result,
} from "./planner";
import { RULES } from "./rules";
import { DAY_PARTS, PART_ORDER, type DayPart, type SetupInput } from "./setup";
import type { ISODate, PlannedSession, PlanReason, SportId } from "./types";

/** Una sesión de tu plan fijo. Los minutos son los habituales de ese deporte (Ajustes). */
export interface RoutineSession {
  /** 0 = lunes … 6 = domingo */
  weekday: number;
  sportId: SportId;
  part: DayPart;
}

/** El plan siempre deja 1 día de descanso (ADR 0017). */
export const ROUTINE_MAX_DAYS = 6;

/** Une a tus horarios la franja de cada sesión fija. */
export function withRoutineSlots(availability: SetupInput["availability"], routine: RoutineSession[]): SetupInput["availability"] {
  const byDay = new Map<number, Set<DayPart>>();
  for (const d of [...availability, ...routine.map((r) => ({ weekday: r.weekday, parts: [r.part] }))]) {
    byDay.set(d.weekday, new Set([...(byDay.get(d.weekday) ?? []), ...d.parts]));
  }
  return [...byDay].sort(([a], [b]) => a - b).map(([weekday, parts]) => ({ weekday, parts: PART_ORDER.filter((p) => parts.has(p)) }));
}

/** Inverso de `withRoutineSlots`: tus horarios sin las franjas de tu plan fijo. */
export function withoutRoutineSlots(availability: SetupInput["availability"], routine: RoutineSession[]): SetupInput["availability"] {
  const fixed = new Set(routine.map((r) => `${r.weekday}_${r.part}`));
  return availability
    .map((d) => ({ ...d, parts: d.parts.filter((p) => !fixed.has(`${d.weekday}_${p}`)) }))
    .filter((d) => d.parts.length > 0);
}

const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Huecos del día con los de tu franja habitual primero (recortados a ella): para decir a qué hora cabe la sesión. */
export function preferPart(windows: BusyBlock[], part: DayPart): BusyBlock[] {
  const from = minutesOf(DAY_PARTS[part].startTime);
  const to = minutesOf(DAY_PARTS[part].endTime);
  const usual = windows
    .map((w) => ({ startMin: Math.max(w.startMin, from), endMin: Math.min(w.endMin, to) }))
    .filter((w) => w.startMin < w.endMin);
  return [...usual, ...windows];
}

export type GenerateWeekInput = GeneratePlanV2Input & {
  routine?: RoutineSession[] | null;
  /**
   * Días con una sesión pendiente en el plan vigente. Un día fijo que no está aquí quedó libre (quitaste o moviste esa
   * sesión): rehacer la semana no lo vuelve a ocupar mientras haya otra opción. Sin plan vigente, o si cambiaste tus
   * ajustes, no se pasa: manda tu plan fijo.
   */
  plannedDates?: ISODate[];
};

/**
 * Arma lo que falta de la semana. Con plan fijo: 1) cada sesión en su día; 2) las que ya no se pueden hacer ese día, en
 * otro de tus horarios, con el mismo deporte; 3) si tu meta pide más días, el resto lo pone el motor de siempre.
 */
export function generateWeek(input: GenerateWeekInput): GeneratePlanV2Result {
  const { routine, plannedDates, ...base } = input;
  const placed = routine?.length ? placeRoutine(base, routine, plannedDates) : [];
  if (placed.length === 0) return generatePlanV2(base);
  const rest = generatePlanV2({ ...base, existingSessions: [...(base.existingSessions ?? []), ...placed] });
  return { sessions: [...placed, ...rest.sessions].sort((a, b) => a.date.localeCompare(b.date)), shortBy: rest.shortBy };
}

type Entry = { weekday: number; sportId: SportId; typical: number; date: ISODate };
type Placed = { entry: Entry; date: ISODate };

function placeRoutine(input: GeneratePlanV2Input, routine: RoutineSession[], plannedDates: ISODate[] | undefined): PlannedSession[] {
  const { context: ctx, targetDays } = input;
  if (!Number.isInteger(targetDays) || targetDays < 1 || targetDays > 7) return [];
  if (!isIsoDate(ctx.weekStart) || weekdayOf(ctx.weekStart) !== 0 || !isIsoDate(ctx.fromDate)) return [];

  const week = datesOfWeek(ctx.weekStart);
  const existing = (input.existingSessions ?? []).filter((s) => week.includes(s.date));
  const active = existing.filter((s) => counts(s, ctx.fromDate));
  const trained = (input.trainedDates ?? []).filter((d) => week.includes(d));
  const covered = new Set([...active.map((s) => s.date), ...trained]);
  const occupied = new Set([...existing.map((s) => s.date), ...trained]);
  const k = Math.min(targetDays - covered.size, 7 - PLAN_V2.MIN_REST_DAYS - covered.size);
  if (k <= 0) return [];

  const maxMin = Math.min(RULES.maxSessionMinutes, RULES.maxDailyMinutes);
  const typicalOf = new Map<SportId, number>();
  for (const s of input.sports) {
    const min = Math.round(s.typicalDurationMin);
    if (Number.isFinite(min) && min >= 1 && !typicalOf.has(s.sportId)) typicalOf.set(s.sportId, Math.min(maxMin, min));
  }
  const byDate = new Map<ISODate, Entry>();
  for (const r of routine) {
    const date = week[r.weekday];
    const typical = typicalOf.get(r.sportId);
    if (date && typical !== undefined && !byDate.has(date)) byDate.set(date, { weekday: r.weekday, sportId: r.sportId, typical, date });
  }
  // Si ese día entrenaste (o conservas una sesión), esa sesión fija ya está cumplida.
  const missing = [...byDate.values()].filter((e) => !covered.has(e.date)).sort((a, b) => a.date.localeCompare(b.date));

  const available = new Set(ctx.availableDates);
  const away = new Set(ctx.awayDates ?? []);
  const placeBound = new Set(ctx.placeBoundSports ?? []);
  const free = (d: ISODate) => d >= ctx.fromDate && available.has(d) && !occupied.has(d);
  const canDo = (e: Entry, d: ISODate) =>
    (!placeBound.has(e.sportId) || !away.has(d) || (ctx.awayAllowedSports?.[d] ?? []).includes(e.sportId)) &&
    hasTimeOn(ctx, e.sportId, e.typical, d);

  // 1. En su día, salvo los que ya habían quedado libres en el plan vigente.
  const planned = new Set(plannedDates ?? []);
  const released = (d: ISODate) => plannedDates !== undefined && byDate.has(d) && !planned.has(d);
  const usual = missing.filter((e) => free(e.date) && canDo(e, e.date) && !released(e.date));
  const placed: Placed[] = usual.slice(0, k).map((entry) => ({ entry, date: entry.date }));

  // 2. Las que no: otro de tus horarios, lo más separado posible; donde ya estaba, si el plan vigente la había movido.
  const used = new Set([...covered, ...placed.map((p) => p.date)]);
  for (const entry of missing.filter((e) => !usual.includes(e))) {
    if (placed.length >= k) break;
    const gap = (d: ISODate) => Math.min(7, ...[...used].map((u) => Math.abs(weekdayOf(u) - weekdayOf(d))));
    const fits = (d: ISODate) => durationOn({ ...ctx, freeMinutes: undefined }, entry.sportId, entry.typical, d) <= roomOn(ctx, d);
    const score = (d: ISODate) => (planned.has(d) ? 100 : 0) + gap(d) * 10 - (fits(d) ? 0 : 15) - weekdayOf(d) * 0.01;
    const date = week
      .filter((d) => d !== entry.date && !released(d) && free(d) && !used.has(d) && canDo(entry, d))
      .sort((a, b) => score(b) - score(a))[0];
    if (!date) continue;
    placed.push({ entry, date });
    used.add(date);
  }
  // 3. Sin otra opción, un día fijo que estaba libre se vuelve a usar (p. ej. borraste el evento que lo ocupaba).
  for (const entry of missing) {
    if (placed.length >= k) break;
    if (!released(entry.date) || used.has(entry.date) || placed.some((p) => p.entry === entry)) continue;
    if (!free(entry.date) || !canDo(entry, entry.date)) continue;
    placed.push({ entry, date: entry.date });
    used.add(entry.date);
  }
  placed.sort((a, b) => a.date.localeCompare(b.date));
  return withIntensity(input, active, placed);
}

/** Intensidad con las reglas del motor (ADR 0017): como máximo 1 exigente cada 3, nunca seguidas, solo en el foco. */
function withIntensity(input: GeneratePlanV2Input, active: PlannedSession[], placed: Placed[]): PlannedSession[] {
  const { context: ctx, starting } = input;
  const focus = input.sports.find((s) => s.sportId === input.focusSportId)?.sportId ?? null;
  const light = new Set(ctx.lightDates ?? []);
  const noHard = new Set([...(ctx.noHardDates ?? []), ...light]);
  const hardDone = active.filter((s) => effectiveIntensity(s, ctx) === "hard").map((s) => s.date);
  const prevHard = prevHardOf(ctx);
  const hard = new Set([...hardDone, ...loggedHardDates(ctx), ...(prevHard ? [prevHard] : [])]);
  let quota = starting ? 0 : Math.floor((active.length + placed.length) / PLAN_V2.HARD_EVERY) - hardDone.length;
  const quality = new Set<ISODate>();
  for (const { entry, date } of placed) {
    if (quota <= 0) break;
    if ((focus && entry.sportId !== focus) || noHard.has(date) || hard.has(addDays(date, -1)) || hard.has(addDays(date, 1))) continue;
    hard.add(date);
    quality.add(date);
    quota--;
  }

  const trainingDays = new Set([...active.map((s) => s.date), ...placed.map((p) => p.date)]);
  return placed.map(({ entry, date }) => {
    const { sportId, typical, weekday } = entry;
    const isQuality = quality.has(date);
    const recovery = !isQuality && hard.has(addDays(date, -1));
    const matchBeforeExam = light.has(date) && FIXED_DURATION_SPORTS.includes(sportId);
    const intensity = isQuality ? "hard" : recovery || starting || matchBeforeExam ? "easy" : "moderate";
    const durationMin = durationOn(ctx, sportId, typical, date);
    const alt = planBFor(sportId, date, { sports: input.sports, partnerSports: input.partnerSports, context: ctx });

    // Solo lo que se decidió arriba, en el mismo orden que el motor (ADR 0021): día → intensidad → duración.
    const reasons: PlanReason[] = [];
    if (date === entry.date) reasons.push({ code: "routine", sportId });
    else {
      reasons.push({ code: "routine_moved", sportId, weekday });
      const glued = trainingDays.has(addDays(date, -1)) || trainingDays.has(addDays(date, 1));
      if (!glued) reasons.push({ code: "spread" });
    }
    if (alt) reasons.push({ code: "plan_b", sportId: alt.sportId });
    if (isQuality) reasons.push({ code: "hard" });
    else if (recovery) reasons.push({ code: "recovery" });
    else if (starting) reasons.push({ code: "starting" });
    else if (intensity === "moderate") reasons.push({ code: "moderate" });
    if (light.has(date)) reasons.push({ code: "exam_week" });
    const room = roomOn(ctx, date);
    if (durationMin < durationOn({ ...ctx, freeMinutes: undefined }, sportId, typical, date)) reasons.push({ code: "fits", freeMin: room });
    else if (!light.has(date) && durationMin < typical) {
      const recentMaxMin = ctx.recentMaxMin![sportId]!;
      reasons.push({ code: "capped", recentMaxMin, durationMin, ...(room < spikeCap(recentMaxMin, sportId) ? { roomMin: room } : {}) });
    }
    return {
      date,
      sportId,
      durationMin,
      intensity,
      status: "pending",
      purpose: isQuality ? "quality" : recovery ? "recovery" : "base",
      reasons,
      ...(alt ? { alt } : {}),
    };
  });
}
