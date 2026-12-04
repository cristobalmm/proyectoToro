import { describe, expect, it } from "vitest";
import { addDays, weekdayOf, weekStartOf } from "./dates";
import { generatePlan, weekOutlook } from "./plan";
import { computeWeekStatus, getConstraints, RULES, sessionLoad, validatePlan } from "./rules";
import type { AvailabilitySlot, PlannedSession, SessionLog } from "./types";

const MON = "2026-11-30"; // lunes
const slot = (weekday: number): AvailabilitySlot => ({ weekday, startTime: "18:00", endTime: "22:00" });
const sports = [
  { sportId: "swimming", typicalDurationMin: 45 },
  { sportId: "tennis", typicalDurationMin: 60 },
];
const log = (date: string, sportId: string, durationMin: number, rpe?: number): SessionLog => ({
  date, sportId, durationMin, rpe, source: "manual",
});
const session = (date: string, sportId = "swimming", durationMin = 45, extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date, sportId, durationMin, intensity: "moderate", status: "pending", ...extra,
});

describe("fechas", () => {
  it("weekdayOf: lunes = 0, domingo = 6", () => {
    expect(weekdayOf("2026-11-30")).toBe(0);
    expect(weekdayOf("2026-12-06")).toBe(6);
  });
  it("weekStartOf devuelve el lunes de esa semana", () => {
    expect(weekStartOf("2026-12-04")).toBe(MON);
    expect(weekStartOf("2026-12-06")).toBe(MON);
    expect(weekStartOf("2026-11-30")).toBe(MON);
  });
  it("addDays cruza meses", () => {
    expect(addDays("2026-11-30", 2)).toBe("2026-12-02");
  });
});

describe("sessionLoad", () => {
  it("es duración × RPE, con RPE por defecto si falta", () => {
    expect(sessionLoad(log(MON, "swimming", 40, 7))).toBe(280);
    expect(sessionLoad(log(MON, "swimming", 40))).toBe(40 * RULES.defaultRpe);
  });
});

describe("getConstraints", () => {
  it("solo ofrece días con horario, desde la fecha indicada hasta el domingo", () => {
    const c = getConstraints([slot(0), slot(2), slot(4), slot(6)], [], MON, "2026-12-02", 150);
    expect(c.availableDates).toEqual(["2026-12-02", "2026-12-04", "2026-12-06"]);
    expect(c.weekStart).toBe(MON);
    expect(c.minRestDays).toBe(RULES.minRestDaysPerWeek);
  });
  it("sin historial, la carga máxima se basa en la meta; con historial, sube como máximo 10%", () => {
    const sinHistoria = getConstraints([slot(0)], [], MON, MON, 150);
    expect(sinHistoria.maxWeeklyLoad).toBeGreaterThanOrEqual(150 * RULES.defaultRpe);
    const conHistoria = getConstraints([slot(0)], [{ weekStart: "2026-11-16", load: 500 }, { weekStart: "2026-11-23", load: 700 }], MON, MON, 150);
    expect(conHistoria.maxWeeklyLoad).toBe(Math.round(600 * 1.1));
  });
});

describe("validatePlan", () => {
  const constraints = getConstraints([0, 1, 2, 3, 4, 5, 6].map(slot), [], MON, MON, 150);

  it("acepta un plan razonable", () => {
    expect(validatePlan([session(MON), session("2026-12-02", "tennis", 60), session("2026-12-04")], constraints)).toEqual({ ok: true });
  });

  it("rechaza sesiones en días sin disponibilidad (desde hoy en adelante)", () => {
    const c = getConstraints([slot(0)], [], MON, MON, 150);
    const r = validatePlan([session("2026-12-01")], c);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.violations.map((v) => v.rule)).toContain("date_not_available");
  });

  it("no revisa disponibilidad de días que ya pasaron", () => {
    const c = getConstraints([slot(4)], [], MON, "2026-12-04", 150);
    expect(validatePlan([session(MON, "swimming", 45, { status: "done" }), session("2026-12-04")], c)).toEqual({ ok: true });
  });

  it("exige al menos un día de descanso en la semana", () => {
    const all = [0, 1, 2, 3, 4, 5, 6].map((i) => session(addDays(MON, i), "swimming", 20));
    const r = validatePlan(all, constraints);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.violations.map((v) => v.rule)).toContain("not_enough_rest_days");
  });

  it("limita días intensos seguidos", () => {
    const hard = [0, 1, 2].map((i) => session(addDays(MON, i), "swimming", 30, { intensity: "hard" }));
    const r = validatePlan(hard, constraints);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.violations.map((v) => v.rule)).toContain("too_many_consecutive_hard_days");
  });

  it("rechaza carga semanal sobre el máximo", () => {
    const c = { ...constraints, maxWeeklyLoad: 300 };
    const r = validatePlan([session(MON, "swimming", 90), session("2026-12-03", "tennis", 90)], c);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.violations.map((v) => v.rule)).toContain("load_exceeds_max");
  });

  it("rechaza sesiones fuera de la semana o con duración inválida", () => {
    const r = validatePlan([session("2026-12-07"), session(MON, "swimming", 0)], constraints);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.violations.map((v) => v.rule)).toEqual(expect.arrayContaining(["outside_week", "invalid_duration"]));
  });
});

describe("generatePlan", () => {
  const allDays = [0, 1, 2, 3, 4, 5, 6].map(slot);

  it("cubre la meta, solo en días disponibles, y el resultado pasa validatePlan", () => {
    const c = getConstraints(allDays, [], MON, MON, 150);
    const plan = generatePlan({ goal: 150, minutesAlreadyDone: 0, sports, constraints: c });
    const total = plan.reduce((s, x) => s + x.durationMin, 0);
    expect(total).toBeGreaterThanOrEqual(150);
    expect(plan.every((s) => c.availableDates.includes(s.date))).toBe(true);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });

  it("separa las sesiones en vez de juntarlas al inicio de la semana", () => {
    const c = getConstraints(allDays, [], MON, MON, 150);
    const days = generatePlan({ goal: 150, minutesAlreadyDone: 0, sports, constraints: c }).map((s) => weekdayOf(s.date));
    for (let i = 1; i < days.length; i++) expect(days[i]! - days[i - 1]!).toBeGreaterThanOrEqual(2);
  });

  it("alterna deportes", () => {
    const c = getConstraints(allDays, [], MON, MON, 300);
    const plan = generatePlan({ goal: 300, minutesAlreadyDone: 0, sports, constraints: c });
    for (let i = 1; i < plan.length; i++) expect(plan[i]!.sportId).not.toBe(plan[i - 1]!.sportId);
  });

  it("descuenta lo ya hecho y no planifica si la meta ya está cumplida", () => {
    const c = getConstraints(allDays, [], MON, "2026-12-03", 150);
    expect(generatePlan({ goal: 150, minutesAlreadyDone: 160, sports, constraints: c })).toEqual([]);
    const rest = generatePlan({ goal: 150, minutesAlreadyDone: 100, sports, constraints: c });
    expect(rest).toHaveLength(1);
  });

  it("si no hay días suficientes, usa los que hay sin violar reglas", () => {
    const c = getConstraints([slot(2)], [], MON, MON, 300);
    const plan = generatePlan({ goal: 300, minutesAlreadyDone: 0, sports, constraints: c });
    expect(plan).toHaveLength(1);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });

  it("no ocupa días que ya tienen sesión (bloqueados)", () => {
    const c = getConstraints(allDays, [], MON, MON, 150);
    const plan = generatePlan({ goal: 150, minutesAlreadyDone: 0, sports, constraints: c, blockedDates: [MON, "2026-12-02"] });
    expect(plan.some((s) => s.date === MON || s.date === "2026-12-02")).toBe(false);
  });
});

describe("computeWeekStatus", () => {
  it("suma minutos y carga de la semana, calcula adherencia y lo que queda", () => {
    const plan = {
      weekStart: MON, targetMinutes: 150, targetLoad: 750,
      sessions: [
        session(MON, "swimming", 45, { status: "done" }),
        session("2026-12-02", "tennis", 60, { status: "skipped" }),
        session("2026-12-04", "swimming", 45),
        session("2026-12-06", "tennis", 60),
      ],
    };
    const logs = [log(MON, "swimming", 45, 6), log("2026-11-29", "tennis", 99)];
    const s = computeWeekStatus(plan, logs, "2026-12-04");
    expect(s.minutesDone).toBe(45);
    expect(s.loadDone).toBe(270);
    expect(s.adherence).toBe(0.5);
    expect(s.remainingSessions.map((x) => x.date)).toEqual(["2026-12-04", "2026-12-06"]);
  });

  it("sin sesiones vencidas, la adherencia es 1", () => {
    const plan = { weekStart: MON, targetMinutes: 150, targetLoad: 0, sessions: [session("2026-12-04")] };
    expect(computeWeekStatus(plan, [], MON).adherence).toBe(1);
  });
});

describe("weekOutlook", () => {
  it("proyecta el total si cumple lo que queda y dice cuánto falta", () => {
    expect(weekOutlook(150, 45, [session("2026-12-04", "swimming", 45), session("2026-12-06", "tennis", 60)])).toEqual({
      goal: 150, done: 45, plannedRemaining: 105, projected: 150, reachable: true, missing: 0,
    });
    expect(weekOutlook(150, 30, [session("2026-12-06", "tennis", 60)]).missing).toBe(60);
  });
});
