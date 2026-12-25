import { describe, expect, it } from "vitest";
import { applyCalendar, dayContexts } from "./calendar";
import type { DayEvent, EventCategory } from "./calendar";
import { addDays, datesOfWeek } from "./dates";
import { buildPlanContextV2 } from "./plan-context";
import { FIXED_DURATION_SPORTS, generatePlanV2, validatePlanV2 } from "./planner";
import type { GeneratePlanV2Input, PlanContextV2 } from "./planner";
import type { Constraints, PlannedSession } from "./types";

// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const WEEK = datesOfWeek(MON);
/** Días suaves con un examen el día `i`: del lunes al examen. */
const until = (i: number) => WEEK.slice(0, i + 1);

const event = (category: EventCategory, date: string): DayEvent => ({ category, startDate: date, endDate: date, allDay: true });
const constraints: Constraints = {
  weekStart: MON, fromDate: MON, availableDates: WEEK, maxWeeklyLoad: 1000, minRestDays: 1, maxConsecutiveHardDays: 2,
};
const calendarOf = (events: DayEvent[]) => applyCalendar(constraints, dayContexts(events, [...WEEK, D(7)]), []);

const ctx = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({ weekStart: MON, fromDate: MON, availableDates: WEEK, ...extra });
const SWIM = (min: number) => [{ sportId: "swimming", typicalDurationMin: min }];
const gen = (context: PlanContextV2, o: Partial<GeneratePlanV2Input> = {}) =>
  generatePlanV2({ targetDays: 4, sports: SWIM(60), focusSportId: "swimming", ...o, context }).sessions;
const hasExamReason = (s: PlannedSession) => (s.reasons ?? []).some((r) => (r.code as string) === "exam_week");
const minutes = (xs: PlannedSession[]) => xs.reduce((n, s) => n + s.durationMin, 0);

describe("applyCalendar — fechas de examen", () => {
  it("lista las fechas de examen de la semana, ordenadas", () => {
    expect(calendarOf([event("exam", D(4)), event("exam", D(1))]).examDates).toEqual([D(1), D(4)]);
  });

  it("sin exámenes en la semana el campo no existe (una interrogación o un examen del lunes siguiente no cuentan)", () => {
    expect(calendarOf([])).not.toHaveProperty("examDates");
    expect(calendarOf([event("quiz", D(3)), event("exam", D(7))])).not.toHaveProperty("examDates");
  });
});

describe("buildPlanContextV2 — días suaves", () => {
  const light = (examDates?: string[]) =>
    buildPlanContextV2({ weekStart: MON, today: MON, calendar: { availableDates: WEEK, examDates }, logs: [] }).context.lightDates;

  it("van del lunes al último examen, inclusive", () => {
    expect(light([D(2), D(4)])).toEqual(until(4));
    expect(light([D(0)])).toEqual([MON]);
  });

  it("sin exámenes no hay días suaves", () => {
    expect(light() ?? []).toEqual([]);
    expect(light([]) ?? []).toEqual([]);
  });
});

describe("generatePlanV2 — semana de examen", () => {
  it("los días suaves nunca son exigentes ni largos, y duran 70% redondeado hacia abajo a 5", () => {
    const xs = gen(ctx({ lightDates: WEEK, recentMaxMin: { swimming: 60 } }));
    expect(xs).toHaveLength(4);
    for (const s of xs) {
      expect(s.intensity).not.toBe("hard");
      expect(s.purpose).not.toBe("long");
      expect(s.durationMin).toBe(40);
    }
  });

  it("el 70% se calcula sobre la duración que tocaría con el tope de 30 días", () => {
    const xs = gen(ctx({ lightDates: WEEK, recentMaxMin: { running: 50 } }), {
      sports: [{ sportId: "running", typicalDurationMin: 90 }], focusSportId: "running",
    });
    expect(xs.map((s) => s.durationMin)).toEqual([35, 35, 35, 35]); // tope 55 → 38,5 → 35
  });

  it.each([[25, 20], [20, 20], [15, 15]])("con típica de %i minutos queda en %i (mínimo 20, o la típica si es menor)", (typical, expected) => {
    const xs = gen(ctx({ lightDates: WEEK }), { sports: SWIM(typical) });
    expect(xs.map((s) => s.durationMin)).toEqual([expected, expected, expected, expected]);
  });

  it("tenis y fútbol conservan su duración, pero van suaves", () => {
    const xs = gen(ctx({ lightDates: WEEK }), {
      sports: [{ sportId: "tennis", typicalDurationMin: 90 }, { sportId: "football", typicalDurationMin: 80 }, { sportId: "running", typicalDurationMin: 40 }],
      focusSportId: "tennis",
      targetDays: 6,
    });
    const fixed = xs.filter((s) => FIXED_DURATION_SPORTS.includes(s.sportId));
    expect(new Set(fixed.map((s) => s.sportId))).toEqual(new Set(["tennis", "football"]));
    for (const s of fixed) {
      expect(s.durationMin).toBe(s.sportId === "tennis" ? 90 : 80);
      expect([s.intensity, s.purpose]).toEqual(["easy", "base"]);
    }
  });

  it("la razón exam_week va en cada sesión de los días suaves y en ninguna otra", () => {
    const xs = gen(ctx({ lightDates: until(2) }));
    expect(xs.some((s) => s.date <= D(2))).toBe(true);
    expect(xs.some((s) => s.date > D(2))).toBe(true);
    for (const s of xs) expect(hasExamReason(s), s.date).toBe(s.date <= D(2));
  });

  it("después del examen vuelven las reglas normales: puede haber una exigente y la duración es la de siempre", () => {
    const after = gen(ctx({ lightDates: until(2) })).filter((s) => s.date > D(2));
    expect(after.some((s) => s.intensity === "hard")).toBe(true);
    for (const s of after) expect(s.durationMin).toBe(60);
  });

  it("con examen el viernes hay los mismos días y menos minutos que sin examen", () => {
    const recentMaxMin = { swimming: 60 };
    for (const targetDays of [2, 3, 4, 5, 6]) {
      const normal = gen(ctx({ recentMaxMin }), { targetDays });
      const exam = gen(ctx({ recentMaxMin, lightDates: until(4) }), { targetDays });
      expect(exam.map((s) => s.date)).toEqual(normal.map((s) => s.date));
      expect(minutes(exam), `meta ${targetDays}`).toBeLessThan(minutes(normal));
    }
  });

  it("las sesiones que ya existen no se tocan", () => {
    const existingSessions: PlannedSession[] = [
      { date: D(0), sportId: "swimming", durationMin: 60, intensity: "moderate", status: "done" },
      { date: D(3), sportId: "swimming", durationMin: 60, intensity: "moderate", status: "pending", editedByUser: true },
    ];
    const snapshot = structuredClone(existingSessions);
    const xs = gen(ctx({ fromDate: D(1), lightDates: until(4) }), { existingSessions });
    expect(existingSessions).toEqual(snapshot);
    expect(xs).toHaveLength(2);
    for (const s of xs) {
      expect([D(0), D(3)]).not.toContain(s.date);
      expect(hasExamReason(s)).toBe(s.date <= D(4));
    }
  });

  it("propiedad: con el examen cualquier día y metas 2 a 6, el plan valida limpio", () => {
    const sets = [SWIM(45), [...SWIM(60), { sportId: "tennis", typicalDurationMin: 90 }], [{ sportId: "football", typicalDurationMin: 90 }, { sportId: "running", typicalDurationMin: 40 }]];
    for (const sports of sets)
      for (let day = 0; day < 7; day++)
        for (const targetDays of [2, 3, 4, 5, 6]) {
          const context = ctx({ lightDates: until(day), noHardDates: until(day).slice(-2), recentMaxMin: { swimming: 45 } });
          const xs = gen(context, { sports, focusSportId: sports[0]!.sportId, targetDays });
          const at = `${sports[0]!.sportId}, examen ${D(day)}, meta ${targetDays}`;
          expect(validatePlanV2(xs, context), at).toMatchObject({ ok: true, blocks: [], warnings: [] });
          for (const s of xs.filter((x) => x.date <= D(day))) {
            expect(s.intensity, at).not.toBe("hard");
            expect(s.purpose, at).not.toBe("long");
            expect(hasExamReason(s), at).toBe(true);
          }
        }
  });
});
