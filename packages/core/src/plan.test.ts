import { applyCalendar, applyOverrides, dayContexts, type DayEvent, type DayOverride } from "./calendar";
import { placeBoundSportsOf } from "./calendar";
import { describe, expect, it } from "vitest";
import { addDays, isIsoDate, weekdayOf, weekStartOf } from "./dates";
import { generatePlan, weekOutlook } from "./plan";
import { computeWeekStatus, getConstraints, RULES, sessionLoad, validatePlan } from "./rules";
import type { AvailabilitySlot, Constraints, PlannedSession, SessionLog } from "./types";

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
  it("sin historial, la carga máxima se basa en la meta (con holgura)", () => {
    const sinHistoria = getConstraints([slot(0)], [], MON, MON, 150);
    expect(sinHistoria.maxWeeklyLoad).toBe(Math.round(150 * RULES.defaultRpe * RULES.noHistoryLoadFactor));
  });
  it("con historial: promedio de las 2 semanas anteriores +10%, pero la meta del usuario siempre cabe", () => {
    const alto = getConstraints([slot(0)], [{ weekStart: "2026-11-16", load: 1000 }, { weekStart: "2026-11-23", load: 1200 }], MON, MON, 150);
    expect(alto.maxWeeklyLoad).toBe(Math.round(1100 * 1.1));
    const bajo = getConstraints([slot(0)], [{ weekStart: "2026-11-16", load: 100 }, { weekStart: "2026-11-23", load: 100 }], MON, MON, 150);
    expect(bajo.maxWeeklyLoad).toBe(150 * RULES.defaultRpe);
  });
  it("ignora historial de la semana actual, semanas viejas y suma semanas repetidas", () => {
    const c = getConstraints(
      [slot(0)],
      [
        { weekStart: MON, load: 50 }, // semana actual: se ignora
        { weekStart: "2025-01-06", load: 9000 }, // vieja: se ignora
        { weekStart: "2026-11-16", load: 600 },
        { weekStart: "2026-11-23", load: 700 },
        { weekStart: "2026-11-23", load: 700 }, // repetida: se suma
      ],
      MON, MON, 150,
    );
    expect(c.maxWeeklyLoad).toBe(Math.round(((600 + 1400) / 2) * 1.1));
  });
  it("limita la meta a 30–600 para calcular la carga", () => {
    expect(getConstraints([slot(0)], [], MON, MON, 100000).maxWeeklyLoad).toBe(Math.round(600 * RULES.defaultRpe * RULES.noHistoryLoadFactor));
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
    const existing = [session(MON, "swimming", 45, { status: "done" }), session("2026-12-02", "tennis", 60, { status: "skipped" })];
    const plan = generatePlan({ goal: 150, minutesAlreadyDone: 45, sports, constraints: c, existingSessions: existing });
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

describe("validatePlan — entradas mal formadas (es la única puerta de entrada)", () => {
  const c = getConstraints([0, 1, 2, 3, 4, 5, 6].map(slot), [], MON, MON, 150);
  const rulesOf = (r: ReturnType<typeof validatePlan>) => (r.ok ? [] : r.violations.map((v) => v.rule));

  it("rechaza intensidad o estado desconocidos", () => {
    expect(rulesOf(validatePlan([session(MON, "swimming", 45, { intensity: "extreme" as never })], c))).toContain("invalid_session");
    expect(rulesOf(validatePlan([session(MON, "swimming", 45, { status: "maybe" as never })], c))).toContain("invalid_session");
  });

  it("rechaza fechas mal formadas o inexistentes", () => {
    expect(rulesOf(validatePlan([session("2026-11-30x")], c))).toContain("invalid_session");
    expect(rulesOf(validatePlan([session("2026-02-30")], c))).toContain("invalid_session");
  });

  it("rechaza restricciones inválidas (semana que no parte en lunes, carga no finita)", () => {
    expect(rulesOf(validatePlan([session(MON)], { ...c, weekStart: "2026-12-01" }))).toContain("invalid_constraints");
    expect(rulesOf(validatePlan([session(MON)], { ...c, maxWeeklyLoad: Number.NaN }))).toContain("invalid_constraints");
  });

  it("limita lo que se puede hacer en un solo día", () => {
    const sameDay = [session(MON, "swimming", 120), session(MON, "tennis", 120)];
    expect(rulesOf(validatePlan(sameDay, c))).toContain("too_much_in_one_day");
  });

  it("las sesiones 'moved' no cuentan como activas", () => {
    const all = [0, 1, 2, 3, 4, 5].map((i) => session(addDays(MON, i), "swimming", 20));
    all.push(session(addDays(MON, 6), "swimming", 20, { status: "moved" }));
    expect(validatePlan(all, c)).toEqual({ ok: true });
  });

  it("detecta días intensos seguidos que vienen de la semana anterior", () => {
    const withCarry = { ...c, carryHardStreak: 2 };
    expect(rulesOf(validatePlan([session(MON, "swimming", 30, { intensity: "hard" })], withCarry))).toContain("too_many_consecutive_hard_days");
  });
});

describe("validatePlan — el pasado no bloquea replanificar", () => {
  it("si lo ya hecho excede la carga, se puede guardar un plan sin sesiones nuevas", () => {
    const c = { ...getConstraints([0, 1, 2, 3, 4, 5, 6].map(slot), [], MON, "2026-12-04", 150), maxWeeklyLoad: 500 };
    const past = [session(MON, "swimming", 100, { status: "done" }), session("2026-12-02", "tennis", 100, { status: "done" })];
    expect(validatePlan(past, c)).toEqual({ ok: true });
    // …pero no se puede AGREGAR más carga encima
    expect(validatePlan([...past, session("2026-12-05", "swimming", 45)], c).ok).toBe(false);
  });
});

describe("generatePlan — robustez", () => {
  const allDays = [0, 1, 2, 3, 4, 5, 6].map(slot);

  it("existentes (incluso intensas) + generadas pasan validatePlan", () => {
    const c = getConstraints(allDays, [], MON, "2026-12-03", 150);
    const existing = [session(MON, "swimming", 60, { status: "done", intensity: "hard" }), session("2026-12-02", "tennis", 30, { status: "skipped" })];
    const fresh = generatePlan({ goal: 150, minutesAlreadyDone: 60, sports, constraints: c, existingSessions: existing });
    expect(fresh.length).toBeGreaterThan(0);
    expect(validatePlan([...existing, ...fresh], c)).toEqual({ ok: true });
  });

  it("si un deporte es muy pesado para la carga que queda, prueba con uno más liviano", () => {
    const c = { ...getConstraints(allDays, [], MON, MON, 150), maxWeeklyLoad: 600 };
    const plan = generatePlan({ goal: 150, minutesAlreadyDone: 0, sports: [{ sportId: "tennis", typicalDurationMin: 200 }, { sportId: "swimming", typicalDurationMin: 30 }], constraints: c });
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.every((s) => s.sportId === "swimming")).toBe(true);
  });

  it("ignora o recorta duraciones inválidas (0, negativas, sobre el máximo)", () => {
    const c = getConstraints(allDays, [], MON, MON, 150);
    expect(generatePlan({ goal: 150, minutesAlreadyDone: 0, sports: [{ sportId: "x", typicalDurationMin: 0 }], constraints: c })).toEqual([]);
    const big = generatePlan({ goal: 150, minutesAlreadyDone: 0, sports: [{ sportId: "x", typicalDurationMin: 500 }], constraints: c });
    expect(big.every((s) => s.durationMin <= RULES.maxSessionMinutes)).toBe(true);
    expect(validatePlan(big, c)).toEqual({ ok: true });
  });

  it("fechas de otras semanas no reducen la capacidad", () => {
    const c = getConstraints(allDays, [], MON, MON, 600);
    const existing = ["2026-12-07", "2026-12-08", "2026-12-09"].map((d) => session(d, "swimming", 45, { status: "done" }));
    const plan = generatePlan({ goal: 600, minutesAlreadyDone: 0, sports, constraints: c, existingSessions: existing });
    expect(plan.length).toBe(6);
  });

  it("con disponibilidad salteada, evita días seguidos cuando hay alternativa", () => {
    const c = getConstraints([0, 1, 4, 5].map(slot), [], MON, MON, 90);
    const days = generatePlan({ goal: 90, minutesAlreadyDone: 0, sports, constraints: c }).map((s) => weekdayOf(s.date));
    expect(days).toHaveLength(2);
    expect(days[1]! - days[0]!).toBeGreaterThanOrEqual(2);
  });

  it("si fromDate es después del domingo, no planifica nada", () => {
    const c = getConstraints(allDays, [], MON, "2026-12-07", 150);
    expect(generatePlan({ goal: 150, minutesAlreadyDone: 0, sports, constraints: c })).toEqual([]);
  });
});

describe("computeWeekStatus — solo la semana", () => {
  it("no muestra como pendientes sesiones de otra semana", () => {
    const plan = { weekStart: MON, targetMinutes: 150, targetLoad: 0, sessions: [session("2026-12-04"), session("2026-12-09")] };
    expect(computeWeekStatus(plan, [], MON).remainingSessions.map((s) => s.date)).toEqual(["2026-12-04"]);
  });
});

describe("fechas — cambio de año y validación", () => {
  it("weekStartOf y addDays cruzan el año", () => {
    expect(weekStartOf("2026-01-01")).toBe("2025-12-29");
    expect(addDays("2025-12-31", 1)).toBe("2026-01-01");
  });
  it("isIsoDate acepta solo fechas reales YYYY-MM-DD", () => {
    expect(isIsoDate("2026-12-04")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-12-04x")).toBe(false);
  });
});

describe("generatePlan — calendario (días fuera de casa)", () => {
  const allDays = [0, 1, 2, 3, 4, 5, 6].map(slot);
  // Jueves a sábado fuera de casa (semana del lunes 2026-11-30).
  const AWAY = ["2026-12-03", "2026-12-04", "2026-12-05"];
  const withCalendar = (goal: number, extra: Partial<Constraints> = {}): Constraints => ({
    ...getConstraints(allDays, [], MON, MON, goal),
    awayDates: AWAY,
    placeBoundSports: ["swimming", "tennis"],
    ...extra,
  });

  it("los deportes de placeBoundSports nunca caen en un día fuera de casa", () => {
    const c = withCalendar(600);
    const plan = generatePlan({ goal: 600, minutesAlreadyDone: 0, sports, constraints: c });
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.filter((s) => AWAY.includes(s.date))).toEqual([]);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });

  it("placeBoundSportsOf deriva los deportes con lugar de sus requisitos, y el plan resultante pasa validatePlan", () => {
    const catalog = [
      { sportId: "padel", requirements: ["court"] },
      { sportId: "running", requirements: [] },
      { sportId: "frontón", requirements: ["partner"] },
    ];
    const c = withCalendar(600, { placeBoundSports: placeBoundSportsOf(catalog) });
    expect(c.placeBoundSports).toEqual(["padel"]);
    const padel = [{ sportId: "padel", typicalDurationMin: 60 }];
    const plan = generatePlan({ goal: 600, minutesAlreadyDone: 0, sports: padel, constraints: c });
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.filter((s) => AWAY.includes(s.date))).toEqual([]);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });

  it("solo natación y tenis con 3 días fuera: usa solo días en casa y puede quedar bajo la meta", () => {
    const c = withCalendar(600);
    const plan = generatePlan({ goal: 600, minutesAlreadyDone: 0, sports, constraints: c });
    const home = c.availableDates.filter((d) => !AWAY.includes(d));
    expect(plan.every((s) => home.includes(s.date))).toBe(true);
    expect(plan.length).toBeLessThanOrEqual(home.length);
    const total = plan.reduce((s, x) => s + x.durationMin, 0);
    expect(total).toBeLessThan(600);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });

  it("si todos los días disponibles son fuera de casa y solo hay deportes con lugar, no planifica nada", () => {
    const c = withCalendar(150, { awayDates: [...getConstraints(allDays, [], MON, MON, 150).availableDates] });
    expect(generatePlan({ goal: 150, minutesAlreadyDone: 0, sports, constraints: c })).toEqual([]);
  });

  it("un deporte sin requisitos (running) puede ir en un día fuera de casa", () => {
    // Solo hay días fuera de casa: si running se planifica, tiene que ser ahí.
    const c = withCalendar(90, { availableDates: AWAY });
    const running = [{ sportId: "running", typicalDurationMin: 45 }];
    const plan = generatePlan({ goal: 90, minutesAlreadyDone: 0, sports: running, constraints: c });
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.every((s) => AWAY.includes(s.date) && s.sportId === "running")).toBe(true);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });


  it("mezclando deportes: en días fuera solo va running; natación y tenis quedan en casa", () => {
    const c = withCalendar(600);
    const mixed = [...sports, { sportId: "running", typicalDurationMin: 40 }];
    const plan = generatePlan({ goal: 600, minutesAlreadyDone: 0, sports: mixed, constraints: c });
    for (const s of plan) if (AWAY.includes(s.date)) expect(s.sportId).toBe("running");
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });
});

describe("generatePlan — días fuera con lugar disponible (awayAllowedSports, fase 2c)", () => {
  const allDays = [0, 1, 2, 3, 4, 5, 6].map(slot);
  // Semana del lunes 2026-11-30: solo el lunes en casa; el resto fuera. Miércoles y viernes hay piscina.
  const HOME = MON;
  const AWAY = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
  const WITH_POOL = ["2026-12-02", "2026-12-04"];
  const withPool = (goal: number, extra: Partial<Constraints> = {}): Constraints => ({
    ...getConstraints(allDays, [], MON, MON, goal),
    awayDates: AWAY,
    placeBoundSports: ["swimming", "tennis"],
    awayAllowedSports: Object.fromEntries(WITH_POOL.map((d) => [d, ["swimming"]])),
    ...extra,
  });
  const swimmingOnly = [{ sportId: "swimming", typicalDurationMin: 45 }];

  it("solo natación, todo fuera salvo un día y dos con piscina: usa esos días y pasa validatePlan", () => {
    const c = withPool(135);
    const plan = generatePlan({ goal: 135, minutesAlreadyDone: 0, sports: swimmingOnly, constraints: c });
    expect(plan.every((s) => [HOME, ...WITH_POOL].includes(s.date))).toBe(true);
    expect(plan.some((s) => WITH_POOL.includes(s.date))).toBe(true);
    expect(plan).toHaveLength(3);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });

  it("natación nunca cae en un día fuera sin piscina", () => {
    const c = withPool(600);
    const plan = generatePlan({ goal: 600, minutesAlreadyDone: 0, sports: swimmingOnly, constraints: c });
    const forbidden = AWAY.filter((d) => !WITH_POOL.includes(d));
    expect(plan.filter((s) => forbidden.includes(s.date))).toEqual([]);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });

  it("tenis no va en un día fuera que solo permite natación; natación sí puede", () => {
    const c = withPool(600);
    const plan = generatePlan({ goal: 600, minutesAlreadyDone: 0, sports, constraints: c });
    expect(plan.length).toBeGreaterThan(1);
    for (const s of plan) {
      if (s.sportId === "tennis") expect(s.date).toBe(HOME);
      if (s.sportId === "swimming") expect([HOME, ...WITH_POOL]).toContain(s.date);
    }
    expect(plan.some((s) => s.sportId === "swimming" && WITH_POOL.includes(s.date))).toBe(true);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });

  it("solo tenis con piscina en los días fuera: solo planifica en casa", () => {
    const c = withPool(600);
    const plan = generatePlan({ goal: 600, minutesAlreadyDone: 0, sports: [{ sportId: "tennis", typicalDurationMin: 60 }], constraints: c });
    expect(plan.map((s) => s.date)).toEqual([HOME]);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
  });
});

describe("generatePlan — emparejamiento sesiones ↔ días (revisión 2c-1)", () => {
  const days5 = ["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
  const base = (extra: Partial<Constraints> = {}): Constraints => ({
    ...getConstraints([0, 1, 2, 3, 4, 5, 6].map((d) => slot(d)), [], "2026-12-07", "2026-12-09", 600),
    availableDates: days5,
    ...extra,
  });

  it("dos deportes con lugar compiten por los mismos días en casa: ninguna sesión queda sin fecha", () => {
    const c = base({ awayDates: ["2026-12-13"], placeBoundSports: ["tennis", "padel"] });
    const plan = generatePlan({
      goal: 600,
      minutesAlreadyDone: 0,
      sports: [
        { sportId: "tennis", typicalDurationMin: 60 },
        { sportId: "running", typicalDurationMin: 60 },
        { sportId: "padel", typicalDurationMin: 45 },
      ],
      constraints: c,
    });
    expect(plan.every((s) => typeof s.date === "string")).toBe(true);
    expect(validatePlan(plan, c)).toEqual({ ok: true });
    // El domingo fuera de casa lo puede usar el trote.
    expect(plan.find((s) => s.date === "2026-12-13")?.sportId ?? "running").toBe("running");
  });

  it("respeta sesiones existentes junto con días fuera que permiten natación", () => {
    const c = base({
      awayDates: ["2026-12-11", "2026-12-12"],
      placeBoundSports: ["swimming", "tennis"],
      awayAllowedSports: { "2026-12-11": ["swimming"] },
    });
    const done = [{ date: "2026-12-09", sportId: "tennis", durationMin: 60, intensity: "moderate" as const, status: "done" as const }];
    const plan = generatePlan({
      goal: 240,
      minutesAlreadyDone: 60,
      sports: [{ sportId: "swimming", typicalDurationMin: 45 }, { sportId: "tennis", typicalDurationMin: 60 }],
      constraints: c,
      existingSessions: done,
    });
    expect(plan.some((s) => s.date === "2026-12-09")).toBe(false);
    expect(plan.find((s) => s.date === "2026-12-12")).toBeUndefined();
    expect(plan.filter((s) => s.date === "2026-12-11").every((s) => s.sportId === "swimming")).toBe(true);
    expect(validatePlan([...done, ...plan], c)).toEqual({ ok: true });
  });
});

describe("generatePlan — propiedad: todo plan generado pasa validatePlan", () => {
  // Generador pseudoaleatorio con semilla fija: si falla, el caso se puede reproducir.
  const rng = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };

  // Más casos u otra semilla: PROPERTY_RUNS=30000 PROPERTY_SEED=777 pnpm --filter @coach/core test
  const RUNS = Number(process.env.PROPERTY_RUNS ?? 3000);
  const SEED = Number(process.env.PROPERTY_SEED ?? 20261205);

  it("semanas al azar con calendario, ajustes y sesiones ya hechas", () => {
    const r = rng(SEED);
    const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]!;
    const week = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
    const catalog = [
      { sportId: "swimming", requirements: ["pool"], dur: 45 },
      { sportId: "tennis", requirements: ["court", "partner"], dur: 60 },
      { sportId: "padel", requirements: ["court"], dur: 60 },
      { sportId: "running", requirements: [], dur: 30 },
      { sportId: "bodyweight", requirements: [], dur: 25 },
    ];
    for (let n = 0; n < RUNS; n++) {
      const slots = week.flatMap((_, wd) => (r() < 0.75 ? [slot(wd)] : []));
      const todayIdx = Math.floor(r() * 7);
      const today = week[todayIdx]!;
      const goal = pick([90, 150, 240, 360, 600]);
      const events: DayEvent[] = [];
      for (const d of week) {
        const x = r();
        if (x < 0.15) events.push({ category: "away", startDate: d, endDate: d, allDay: true });
        else if (x < 0.22) events.push({ category: "exam", startDate: d, endDate: d, allDay: true });
        else if (x < 0.3) events.push({ category: "quiz", startDate: d, endDate: d, allDay: true });
        else if (x < 0.45) events.push({ category: "busy", startDate: d, endDate: d, allDay: false, startMin: 420, endMin: 420 + Math.floor(r() * 900) });
      }
      const overrides: DayOverride[] = week
        .filter(() => r() < 0.2)
        .map((d) => ({
          dateFrom: d,
          dateTo: d,
          away: r() < 0.5 ? r() < 0.5 : null,
          facilities: r() < 0.5 ? [pick([["pool"], ["court"], ["pool", "court"], []])].flat() : null,
          load: pick(["normal", "high", null] as const),
          noTraining: r() < 0.3 ? true : null,
        }));
      const sports = catalog.filter(() => r() < 0.6);
      if (sports.length === 0) continue;
      const done = week.slice(0, todayIdx).flatMap((d) =>
        r() < 0.4 ? [{ date: d, sportId: pick(sports).sportId, durationMin: pick([30, 60, 90]), intensity: pick(["moderate", "hard"] as const), status: "done" as const }] : [],
      );
      const contexts = applyOverrides(dayContexts(events, week), overrides);
      const c = applyCalendar(getConstraints(slots, [], week[0]!, today, goal), contexts, slots, catalog);
      const plan = generatePlan({
        goal,
        minutesAlreadyDone: done.reduce((s, x) => s + x.durationMin, 0),
        sports: sports.map((s) => ({ sportId: s.sportId, typicalDurationMin: s.dur })),
        constraints: c,
        existingSessions: done,
      });
      const result = validatePlan([...done, ...plan], c);
      if (!result.ok) throw new Error(`caso ${n}: ${JSON.stringify(result)}`);
    }
  });
});
