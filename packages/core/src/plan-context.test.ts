import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import { buildPlanContextV2, plannedWeekLoad } from "./plan-context";
import { recentMaxBySport } from "./planner";
import { plannedLoad } from "./rules";
import type { PlannedSession, SessionLog } from "./types";

// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13. "Hoy" = miércoles 2026-12-09.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const WEEK = datesOfWeek(MON);
const PREV_SUN = addDays(MON, -1);
const PREV_SAT = addDays(MON, -2);
const TODAY = D(2);

const log = (date: string, extra: Partial<SessionLog> = {}): SessionLog => ({
  date, sportId: "swimming", durationMin: 45, source: "manual", ...extra,
});
const session = (date: string, extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date, sportId: "swimming", durationMin: 45, intensity: "moderate", status: "pending", ...extra,
});
const build = (overrides: Partial<Parameters<typeof buildPlanContextV2>[0]> = {}) =>
  buildPlanContextV2({
    weekStart: MON,
    today: TODAY,
    calendar: { availableDates: WEEK },
    logs: [],
    ...overrides,
  });

describe("buildPlanContextV2 — campos copiados", () => {
  it("copia weekStart y usa hoy como fromDate", () => {
    const { context } = build();
    expect(context.weekStart).toBe(MON);
    expect(context.fromDate).toBe(TODAY);
  });

  it("copia los campos del calendario tal como vienen", () => {
    const calendar = {
      availableDates: [D(2), D(4), D(6)],
      awayDates: [D(4)],
      noHardDates: [D(6)],
      placeBoundSports: ["swimming", "tennis"],
      awayAllowedSports: { [D(4)]: ["swimming"] },
    };
    const { context } = build({ calendar });
    expect(context.availableDates).toEqual(calendar.availableDates);
    expect(context.awayDates).toEqual(calendar.awayDates);
    expect(context.noHardDates).toEqual(calendar.noHardDates);
    expect(context.placeBoundSports).toEqual(calendar.placeBoundSports);
    expect(context.awayAllowedSports).toEqual(calendar.awayAllowedSports);
  });

  it("acepta un calendario sin días disponibles", () => {
    const { context } = build({ calendar: { availableDates: [] } });
    expect(context.availableDates).toEqual([]);
  });
});

describe("buildPlanContextV2 — recentMaxMin", () => {
  it("coincide con recentMaxBySport(logs, hoy)", () => {
    const logs = [
      log(addDays(TODAY, -3), { durationMin: 60 }),
      log(addDays(TODAY, -10), { durationMin: 75 }),
      log(addDays(TODAY, -5), { sportId: "tennis", durationMin: 90 }),
    ];
    const { context } = build({ logs });
    expect(context.recentMaxMin).toEqual(recentMaxBySport(logs, TODAY));
    expect(context.recentMaxMin).toEqual({ swimming: 75, tennis: 90 });
  });

  it("ignora registros de hoy, del futuro y de hace más de 30 días", () => {
    const logs = [
      log(TODAY, { durationMin: 120 }),
      log(addDays(TODAY, 2), { durationMin: 130 }),
      log(addDays(TODAY, -31), { durationMin: 140 }),
      log(addDays(TODAY, -30), { durationMin: 50 }),
    ];
    const { context } = build({ logs });
    expect(context.recentMaxMin).toEqual({ swimming: 50 });
  });

  it("ignora registros inválidos (duración 0)", () => {
    const { context } = build({ logs: [log(addDays(TODAY, -2), { durationMin: 0 })] });
    expect(context.recentMaxMin).toEqual({});
  });

  it("sin registros deja recentMaxMin vacío", () => {
    expect(build().context.recentMaxMin).toEqual({});
  });
});

describe("buildPlanContextV2 — prevHardDate", () => {
  it("es el domingo anterior si hay un registro exigente válido ese domingo", () => {
    const { context } = build({ logs: [log(PREV_SUN, { intensity: "hard" })] });
    expect(context.prevHardDate).toBe(PREV_SUN);
  });

  it("es el domingo anterior si la semana previa tiene una sesión exigente hecha ese domingo", () => {
    const { context } = build({
      prevWeekSessions: [session(PREV_SUN, { intensity: "hard", status: "done" })],
    });
    expect(context.prevHardDate).toBe(PREV_SUN);
  });

  it("es null sin registros ni sesiones previas", () => {
    expect(build().context.prevHardDate).toBeNull();
  });

  it("es null si la exigente fue el sábado y no el domingo", () => {
    const { context } = build({
      logs: [log(PREV_SAT, { intensity: "hard" })],
      prevWeekSessions: [session(PREV_SAT, { intensity: "hard", status: "done" })],
    });
    expect(context.prevHardDate).toBeNull();
  });

  it("es null si el registro del domingo no es exigente", () => {
    const { context } = build({ logs: [log(PREV_SUN, { intensity: "moderate" }), log(PREV_SUN)] });
    expect(context.prevHardDate).toBeNull();
  });

  it("es null si la sesión exigente del domingo quedó pendiente u omitida", () => {
    const { context } = build({
      prevWeekSessions: [
        session(PREV_SUN, { intensity: "hard", status: "pending" }),
        session(PREV_SUN, { intensity: "hard", status: "skipped" }),
        session(PREV_SUN, { intensity: "hard", status: "moved" }),
      ],
    });
    expect(context.prevHardDate).toBeNull();
  });

  it("es null si el registro exigente del domingo es inválido (duración 0)", () => {
    const { context } = build({ logs: [log(PREV_SUN, { intensity: "hard", durationMin: 0 })] });
    expect(context.prevHardDate).toBeNull();
  });

  it("planificada exigente pero registrada suave: manda lo que registraste", () => {
    const prevWeekSessions = [session(PREV_SUN, { intensity: "hard", status: "done", alt: { sportId: "running", durationMin: 30 } })];
    expect(build({ prevWeekSessions, logs: [log(PREV_SUN, { intensity: "easy" })] }).context.prevHardDate).toBeNull();
    // También si hiciste el plan B.
    expect(build({ prevWeekSessions, logs: [log(PREV_SUN, { sportId: "running", intensity: "easy" })] }).context.prevHardDate).toBeNull();
    // Un registro sin intensidad, o de otra cosa, no dice nada de esa sesión.
    expect(build({ prevWeekSessions, logs: [log(PREV_SUN)] }).context.prevHardDate).toBe(PREV_SUN);
    expect(build({ prevWeekSessions, logs: [log(PREV_SUN, { sportId: "tennis", intensity: "easy" })] }).context.prevHardDate).toBe(PREV_SUN);
  });

  it("es null si la sesión del domingo está hecha pero no es exigente", () => {
    const { context } = build({ prevWeekSessions: [session(PREV_SUN, { status: "done", intensity: "easy" })] });
    expect(context.prevHardDate).toBeNull();
  });
});

describe("buildPlanContextV2 — trainedDates", () => {
  it("lista los días con registros válidos de la semana hasta hoy, incluido hoy", () => {
    const { trainedDates } = build({ logs: [log(D(0)), log(TODAY)] });
    expect(trainedDates).toEqual([D(0), TODAY]);
  });

  it("excluye días futuros y de la semana anterior", () => {
    const { trainedDates } = build({ logs: [log(PREV_SUN), log(D(1)), log(addDays(TODAY, 1)), log(D(6))] });
    expect(trainedDates).toEqual([D(1)]);
  });

  it("colapsa duplicados y ordena ascendente", () => {
    const { trainedDates } = build({
      logs: [log(TODAY), log(D(0), { sportId: "tennis" }), log(TODAY, { sportId: "tennis" }), log(D(0))],
    });
    expect(trainedDates).toEqual([D(0), TODAY]);
  });

  it("ignora registros inválidos", () => {
    const { trainedDates } = build({ logs: [log(D(1), { durationMin: 0 }), log(TODAY, { durationMin: Number.NaN })] });
    expect(trainedDates).toEqual([]);
  });

  it("es vacío si no hay registros (semana vacía)", () => {
    expect(build().trainedDates).toEqual([]);
  });
});

describe("plannedWeekLoad", () => {
  it("devuelve 0 con una lista vacía", () => {
    expect(plannedWeekLoad([], TODAY)).toBe(0);
  });

  it("suma la carga de sesiones hechas y pendientes desde hoy", () => {
    const sessions = [
      session(D(0), { status: "done", intensity: "hard", durationMin: 60 }), // 60 × 7 = 420
      session(TODAY, { status: "pending", intensity: "moderate", durationMin: 45 }), // 45 × 5 = 225
      session(D(5), { status: "pending", intensity: "easy", durationMin: 30 }), // 30 × 3 = 90
    ];
    expect(plannedWeekLoad(sessions, TODAY)).toBe(735);
    expect(plannedWeekLoad(sessions, TODAY)).toBe(sessions.reduce((s, x) => s + plannedLoad(x), 0));
  });

  it("no cuenta pendientes de días que ya pasaron", () => {
    const sessions = [session(D(0), { status: "pending" }), session(D(1), { status: "pending" })];
    expect(plannedWeekLoad(sessions, TODAY)).toBe(0);
  });

  it("no cuenta sesiones omitidas ni movidas", () => {
    const sessions = [
      session(D(4), { status: "skipped" }),
      session(D(5), { status: "moved" }),
      session(D(0), { status: "skipped", intensity: "hard" }),
    ];
    expect(plannedWeekLoad(sessions, TODAY)).toBe(0);
  });

  it("cuenta las sesiones hechas aunque sean de días pasados", () => {
    const sessions = [session(D(0), { status: "done", durationMin: 40 })]; // 40 × 5
    expect(plannedWeekLoad(sessions, TODAY)).toBe(200);
  });

  it("mezcla: solo suma las que cuentan", () => {
    const sessions = [
      session(D(0), { status: "done", durationMin: 30, intensity: "easy" }), // 90
      session(D(1), { status: "pending", durationMin: 60, intensity: "hard" }), // pasada: 0
      session(D(3), { status: "skipped", durationMin: 60, intensity: "hard" }), // 0
      session(D(6), { status: "pending", durationMin: 50, intensity: "hard" }), // 350
    ];
    expect(plannedWeekLoad(sessions, TODAY)).toBe(440);
  });
});

describe("buildPlanContextV2 — loggedIntensity", () => {
  it("es {} sin registros o si ninguno dice la intensidad", () => {
    expect(build().context.loggedIntensity).toEqual({});
    expect(build({ logs: [log(D(0)), log(TODAY, { rpe: 9 })] }).context.loggedIntensity).toEqual({});
  });

  it("agrupa por fecha y deporte, desde el lunes hasta hoy inclusive", () => {
    const logs = [
      log(D(0), { intensity: "easy" }),
      log(D(0), { sportId: "tennis", intensity: "hard" }),
      log(TODAY, { intensity: "moderate" }),
    ];
    expect(build({ logs }).context.loggedIntensity).toEqual({
      [D(0)]: { swimming: "easy", tennis: "hard" },
      [TODAY]: { swimming: "moderate" },
    });
  });

  it("con varios registros del mismo deporte y día se queda con la más alta, en cualquier orden", () => {
    const logs = [
      log(D(0), { intensity: "hard" }), log(D(0), { intensity: "easy" }), log(D(0)),
      log(D(1), { intensity: "easy" }), log(D(1), { intensity: "moderate" }),
    ];
    const expected = { [D(0)]: { swimming: "hard" }, [D(1)]: { swimming: "moderate" } };
    expect(build({ logs }).context.loggedIntensity).toEqual(expected);
    expect(build({ logs: [...logs].reverse() }).context.loggedIntensity).toEqual(expected);
  });

  it("ignora registros inválidos, futuros y de otra semana", () => {
    const logs = [
      log(D(1), { intensity: "hard", durationMin: 0 }),
      log(addDays(TODAY, 1), { intensity: "hard" }),
      log(PREV_SUN, { intensity: "hard" }),
      log(D(7), { intensity: "hard" }),
    ];
    expect(build({ logs }).context.loggedIntensity).toEqual({});
  });
});
