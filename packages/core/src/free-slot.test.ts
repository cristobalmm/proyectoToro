import { describe, expect, it } from "vitest";
import { applyCalendar, dayContexts, freeWindows, windowFor } from "./calendar";
import type { BusyBlock, DayContext } from "./calendar";
import { addDays, datesOfWeek } from "./dates";
import { alternativeFor } from "./edit";
import { buildPlanContextV2 } from "./plan-context";
import { FIXED_DURATION_SPORTS, generatePlanV2, planBFor, validatePlanV2 } from "./planner";
import type { GeneratePlanV2Input, PlanContextV2 } from "./planner";
import type { AvailabilitySlot, Constraints, ISODate, PlannedSession } from "./types";

// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const WEEK = datesOfWeek(MON);
const hm = (h: number, m = 0) => h * 60 + m;

const slot = (weekday: number, startTime: string, endTime: string): AvailabilitySlot => ({ weekday, startTime, endTime });
/** Contexto de la semana con bloques ocupados en algunas fechas. */
const contexts = (busy: Record<ISODate, BusyBlock[]> = {}): Record<ISODate, DayContext> => {
  const c = dayContexts([], WEEK);
  for (const [d, b] of Object.entries(busy)) c[d]!.busy = b;
  return c;
};
const everyDay = (min: number): Record<ISODate, number> => Object.fromEntries(WEEK.map((d) => [d, min]));

const ctx = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({ weekStart: MON, fromDate: MON, availableDates: WEEK, ...extra });
const SWIM = { sportId: "swimming", typicalDurationMin: 60 };
const TENNIS = { sportId: "tennis", typicalDurationMin: 90 };
const FOOTBALL = { sportId: "football", typicalDurationMin: 90 };
const RUN = { sportId: "running", typicalDurationMin: 40 };
const gen = (context: PlanContextV2, o: Partial<GeneratePlanV2Input> = {}) =>
  generatePlanV2({ targetDays: 3, sports: [SWIM], ...o, context });
const pending = (extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date: MON, sportId: "swimming", durationMin: 60, intensity: "moderate", status: "pending", ...extra,
});

describe("freeWindows", () => {
  it("sin nada ocupado el hueco es la franja completa", () => {
    expect(freeWindows(contexts(), [slot(0, "18:00", "22:00")], [MON])).toEqual({ [MON]: [{ startMin: hm(18), endMin: hm(22) }] });
  });

  it("un bloque al medio parte la franja en dos huecos", () => {
    const c = contexts({ [MON]: [{ startMin: hm(19), endMin: hm(20) }] });
    expect(freeWindows(c, [slot(0, "18:00", "22:00")], [MON])[MON]).toEqual([
      { startMin: hm(18), endMin: hm(19) },
      { startMin: hm(20), endMin: hm(22) },
    ]);
  });

  it("no deja huecos vacíos cuando lo ocupado toca los bordes o cubre todo", () => {
    const c = contexts({ [D(0)]: [{ startMin: hm(17), endMin: hm(19) }, { startMin: hm(21), endMin: hm(22) }], [D(1)]: [{ startMin: 0, endMin: hm(24) }] });
    const w = freeWindows(c, [slot(0, "18:00", "22:00"), slot(1, "18:00", "22:00")], [D(0), D(1)]);
    expect(w).toEqual({ [D(0)]: [{ startMin: hm(19), endMin: hm(21) }], [D(1)]: [] });
  });

  it("ordena por inicio los huecos de varias franjas", () => {
    const w = freeWindows(contexts(), [slot(0, "18:00", "20:00"), slot(0, "07:00", "08:30")], [MON]);
    expect(w[MON]!.map((x) => x.startMin)).toEqual([hm(7), hm(18)]);
  });

  it("las franjas contiguas se unen en un solo hueco", () => {
    const w = freeWindows(contexts(), [slot(0, "19:00", "20:00"), slot(0, "18:00", "19:00")], [MON]);
    expect(w[MON]).toEqual([{ startMin: hm(18), endMin: hm(20) }]);
  });

  it("un día sin franjas queda con lista vacía", () => {
    expect(freeWindows(contexts(), [slot(0, "18:00", "22:00")], [D(1)])).toEqual({ [D(1)]: [] });
  });

  it("ignora las franjas con horas inválidas", () => {
    const w = freeWindows(contexts(), [slot(0, "xx:yy", "22:00"), slot(0, "18:00", ""), slot(0, "19:00", "20:00")], [MON]);
    expect(w[MON]).toEqual([{ startMin: hm(19), endMin: hm(20) }]);
  });
});

describe("windowFor", () => {
  const windows = [{ startMin: hm(7), endMin: hm(8) }, { startMin: hm(18), endMin: hm(20) }, { startMin: hm(21), endMin: hm(23) }];

  it("da el primer hueco donde cabe la sesión, aunque quepa justa", () => {
    expect(windowFor(windows, 60)).toEqual(windows[0]);
    expect(windowFor(windows, 61)).toEqual(windows[1]);
  });

  it("fromMin recorta el inicio del hueco y salta los que ya no alcanzan", () => {
    expect(windowFor(windows, 60, hm(18, 30))).toEqual({ startMin: hm(18, 30), endMin: hm(20) });
    expect(windowFor(windows, 60, hm(19, 30))).toEqual(windows[2]);
  });

  it("devuelve null si no cabe en ningún hueco", () => {
    expect(windowFor(windows, 121)).toBeNull();
    expect(windowFor(windows, 60, hm(22, 1))).toBeNull();
    expect(windowFor([], 30)).toBeNull();
  });
});

describe("applyCalendar — minutos libres", () => {
  const constraints: Constraints = {
    weekStart: MON, fromDate: MON, availableDates: WEEK, maxWeeklyLoad: 1000, minRestDays: 1, maxConsecutiveHardDays: 2,
  };

  it("da el hueco más largo de cada fecha disponible con franjas", () => {
    const c = contexts({ [MON]: [{ startMin: hm(19), endMin: hm(20) }] });
    const r = applyCalendar(constraints, c, [slot(0, "18:00", "22:00"), slot(2, "07:00", "08:00"), slot(2, "18:00", "19:30")]);
    expect(r.freeMinutes).toEqual({ [D(0)]: 120, [D(2)]: 90 });
  });

  it("no incluye fechas que dejaron de estar disponibles: bloqueadas o con menos de 45 minutos", () => {
    const c = contexts({ [D(1)]: [{ startMin: hm(18, 44), endMin: hm(22) }] });
    c[D(0)]!.blocked = true;
    const r = applyCalendar(constraints, c, [0, 1, 2].map((w) => slot(w, "18:00", "22:00")));
    expect(r.availableDates).toEqual(WEEK.slice(2));
    expect(r.freeMinutes).toEqual({ [D(2)]: 240 });
  });

  it("sin franjas válidas las fechas siguen disponibles y freeMinutes queda vacío", () => {
    const r = applyCalendar(constraints, contexts(), [slot(0, "xx:yy", "22:00")]);
    expect(r.availableDates).toEqual(WEEK);
    expect(r.freeMinutes).toEqual({});
  });
});

it("buildPlanContextV2 copia los minutos libres del calendario", () => {
  const freeMinutes = { [MON]: 90 };
  const { context } = buildPlanContextV2({ weekStart: MON, today: MON, calendar: { availableDates: WEEK, freeMinutes }, logs: [] });
  expect(context.freeMinutes).toEqual(freeMinutes);
});

describe("generatePlanV2 — el hueco del día", () => {
  it("recorta la sesión al hueco redondeado hacia abajo a 5 y lo explica", () => {
    const { sessions } = gen(ctx({ freeMinutes: everyDay(47) }));
    expect(sessions).toHaveLength(3);
    for (const s of sessions) {
      expect(s.durationMin).toBe(45);
      expect(s.reasons).toContainEqual({ code: "fits", freeMin: 47 });
    }
  });

  it("la sesión larga también respeta el hueco", () => {
    const base = { recentMaxMin: { swimming: 60 } };
    const o = { focusSportId: "swimming" };
    expect(Math.max(...gen(ctx(base), o).sessions.map((s) => s.durationMin))).toBe(65);
    for (const s of gen(ctx({ ...base, freeMinutes: everyDay(62) }), o).sessions) expect(s.durationMin).toBeLessThanOrEqual(60);
  });

  it("con huecos de sobra el plan es igual que sin freeMinutes", () => {
    const o = { sports: [SWIM, TENNIS, FOOTBALL, RUN], focusSportId: "swimming", targetDays: 5 };
    expect(gen(ctx({ freeMinutes: everyDay(240) }), o)).toEqual(gen(ctx(), o));
  });

  it("un partido que no cabe entero no va ese día: va otro deporte que quepa, con la razón no_time", () => {
    const o = { sports: [TENNIS, SWIM], focusSportId: "tennis" };
    const dates = [D(0), D(2), D(4)];
    const one = gen(ctx({ availableDates: dates, freeMinutes: { ...everyDay(120), [D(2)]: 60 } }), o).sessions;
    expect(one.map((s) => s.date)).toEqual(dates);
    expect(one[1]!.sportId).toBe("swimming");
    // Si ningún día da para el partido, toda la semana es del otro deporte y lo dice.
    const all = gen(ctx({ freeMinutes: everyDay(60) }), o).sessions;
    expect(all.map((x) => x.sportId)).toEqual(["swimming", "swimming", "swimming"]);
    expect(all.flatMap((x) => x.reasons ?? [])).toContainEqual({ code: "no_time", sportId: "swimming" });
  });

  it("sin otro deporte, el día donde no cabe el partido no es candidato", () => {
    const r = gen(ctx({ freeMinutes: { ...everyDay(60), [D(1)]: 90, [D(4)]: 120 } }), { sports: [TENNIS] });
    expect(r.sessions.map((s) => [s.date, s.durationMin])).toEqual([[D(1), 90], [D(4), 90]]);
    expect(r.shortBy).toBe(1);
  });

  it("el plan B también se recorta al hueco", () => {
    const { sessions } = gen(ctx({ freeMinutes: everyDay(92) }), { sports: [FOOTBALL, { ...RUN, typicalDurationMin: 120 }], focusSportId: "football" });
    const football = sessions.filter((s) => s.sportId === "football");
    expect(football.length).toBeGreaterThan(0);
    for (const s of football) {
      expect(s.durationMin).toBe(90);
      expect(s.alt).toEqual({ sportId: "running", durationMin: 90 });
    }
  });
});

describe("generatePlanV2 — la invitación a alargar (stretch)", () => {
  // Trote típico 45 y máximo 45 → tope 49: sin larga, pero invita a llegar a 49 en la última sesión base.
  const stretchDates = (extra: Partial<PlanContextV2> = {}) =>
    gen(ctx({ recentMaxMin: { running: 45 }, ...extra }), { sports: [{ ...RUN, typicalDurationMin: 45 }], focusSportId: "running" })
      .sessions.filter((s) => s.reasons?.some((r) => r.code === "stretch"))
      .map((s) => s.date);

  it("nunca invita a pasar el hueco del día: va a otro día o no va", () => {
    expect(stretchDates()).toEqual([D(6)]);
    expect(stretchDates({ freeMinutes: everyDay(49) })).toEqual([D(6)]);
    expect(stretchDates({ freeMinutes: { ...everyDay(60), [D(6)]: 48 } })).toEqual([D(3)]);
    expect(stretchDates({ freeMinutes: everyDay(48) })).toEqual([]);
  });

  it("nunca invita a alargar en un día suave", () => {
    expect(stretchDates({ lightDates: [D(6)] })).toEqual([D(3)]);
    expect(stretchDates({ lightDates: WEEK })).toEqual([]);
  });
});

describe("planBFor — hueco y días suaves", () => {
  const planB = (context: Partial<PlanContextV2>, sports = [FOOTBALL, RUN]) => planBFor("football", MON, { sports, context });

  it("recorta el plan B al hueco del día y salta el partido que no cabe", () => {
    expect(planB({})).toEqual({ sportId: "running", durationMin: 40 });
    expect(planB({ freeMinutes: { [MON]: 32 } })).toEqual({ sportId: "running", durationMin: 30 });
    expect(planB({ freeMinutes: { [MON]: 60 } }, [FOOTBALL, TENNIS, RUN])).toEqual({ sportId: "running", durationMin: 40 });
  });

  it("acorta el plan B solo en los días suaves", () => {
    const sports = [FOOTBALL, { ...RUN, typicalDurationMin: 60 }];
    expect(planB({ lightDates: [MON] }, sports)).toEqual({ sportId: "running", durationMin: 40 }); // 60 × 0,7 = 42 → 40
    expect(planB({ lightDates: [D(1)] }, sports)).toEqual({ sportId: "running", durationMin: 60 });
  });
});

describe("validatePlanV2 — no_room", () => {
  const context = ctx({ fromDate: D(1), freeMinutes: everyDay(47) });
  const noRoom = (s: PlannedSession, c = context) => validatePlanV2([s], c).warnings.filter((w) => w.rule === "no_room");

  it("advierte si una pendiente dura más que el hueco, e indica cuál", () => {
    const r = validatePlanV2([pending({ date: D(2), durationMin: 47 }), pending({ date: D(4), durationMin: 48 })], context);
    expect(r.ok).toBe(false);
    expect(r.blocks).toEqual([]);
    expect(r.warnings).toMatchObject([{ rule: "no_room", level: "warn", sessionIndex: 1 }]);
  });

  it("no advierte por lo hecho, lo pasado ni los días sin dato", () => {
    expect(noRoom(pending({ date: D(1), status: "done" }))).toEqual([]);
    expect(noRoom(pending({ date: D(0) }))).toEqual([]);
    expect(noRoom(pending({ date: D(2) }), ctx({ freeMinutes: { [D(3)]: 47 } }))).toEqual([]);
    expect(noRoom(pending({ date: D(2) }))).toHaveLength(1);
  });
});

describe("alternativeFor — no_room", () => {
  const alternative = (s: PlannedSession, c: PlanContextV2) => {
    const w = validatePlanV2([s], c).warnings.find((x) => x.rule === "no_room");
    expect(w).toBeDefined();
    return alternativeFor(w!, [s], c, 0);
  };

  it("ofrece acortar la sesión al hueco redondeado hacia abajo a 5", () => {
    expect(alternative(pending(), ctx({ freeMinutes: everyDay(47) }))).toEqual({ durationMin: 45 });
  });

  it("nunca ofrece acortar un partido: otro día que valide limpio, o nada", () => {
    const c = ctx({ freeMinutes: { ...everyDay(120), [MON]: 60 } });
    const s = pending({ sportId: "tennis", durationMin: 90 });
    const alt = alternative(s, c);
    if (alt === null) return;
    expect(alt).not.toHaveProperty("durationMin");
    expect(validatePlanV2([{ ...s, ...alt }], c).ok).toBe(true);
  });
});

it("propiedad: con cualquier combinación de huecos, deportes y metas, lo generado cabe y valida limpio", () => {
  const FREE = [45, 60, 90, 120];
  const SETS = [[SWIM], [TENNIS], [FOOTBALL, RUN], [TENNIS, SWIM], [SWIM, TENNIS, FOOTBALL, RUN]];
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let n = 0; n < 60; n++) {
    const freeMinutes = Object.fromEntries(WEEK.map((d) => [d, FREE[Math.floor(next() * FREE.length)]!]));
    for (const sports of SETS)
      for (const focusSportId of [null, sports[0]!.sportId])
        for (const targetDays of [2, 3, 4, 5, 6]) {
          const context = ctx({ freeMinutes, recentMaxMin: n % 2 ? { swimming: 60 } : {} });
          const { sessions } = gen(context, { sports, focusSportId, targetDays });
          const at = JSON.stringify({ freeMinutes, sports: sports.map((s) => s.sportId), focusSportId, targetDays });
          expect(validatePlanV2(sessions, context), at).toMatchObject({ ok: true, blocks: [], warnings: [] });
          for (const s of sessions) {
            expect(s.durationMin, at).toBeLessThanOrEqual(freeMinutes[s.date]!);
            if (s.alt) expect(s.alt.durationMin, at).toBeLessThanOrEqual(freeMinutes[s.date]!);
            if (FIXED_DURATION_SPORTS.includes(s.sportId)) expect(s.durationMin, at).toBe(90);
          }
        }
  }
});

describe("los días y turnos con poco espacio", () => {
  const free = (o: Record<number, number>, rest: number) => Object.fromEntries(WEEK.map((d, i) => [d, o[i] ?? rest]));

  it("prefiere un día donde el foco cabe completo", () => {
    const hike = gen(ctx({ freeMinutes: free({ 5: 480 }, 45) }), { targetDays: 1, sports: [{ sportId: "hiking", typicalDurationMin: 180 }], focusSportId: "hiking" });
    expect(hike.sessions.map((s) => [s.date, s.durationMin])).toEqual([[D(5), 180]]);
    const tennis = gen(ctx({ freeMinutes: free({ 2: 180 }, 45) }), { targetDays: 1, sports: [TENNIS, SWIM], focusSportId: "tennis" });
    expect(tennis.sessions.map((s) => [s.date, s.sportId])).toEqual([[D(2), "tennis"]]);
  });

  it("si los partidos no caben en suficientes días, se conserva el día de fuerza", () => {
    const { sessions } = gen(ctx({ availableDates: [D(0), D(2), D(4), D(5)], freeMinutes: free({ 5: 200 }, 45) }), {
      targetDays: 4,
      sports: [TENNIS, { sportId: "swimming", typicalDurationMin: 45 }, { sportId: "gym", typicalDurationMin: 45 }],
      focusSportId: "tennis",
    });
    expect(sessions).toHaveLength(4);
    expect(sessions.map((s) => s.sportId)).toEqual(expect.arrayContaining(["tennis", "gym"]));
  });

  it("con sesiones muy cortas sin impacto también dice hasta dónde puedes llegar", () => {
    const { sessions } = gen(ctx({ recentMaxMin: { swimming: 15 } }), { sports: [{ sportId: "swimming", typicalDurationMin: 15 }], focusSportId: "swimming" });
    expect(sessions.flatMap((s) => s.reasons ?? [])).toContainEqual({ code: "stretch", recentMaxMin: 15, maxMin: 18 });
  });
});
