import { describe, expect, it } from "vitest";
import { adaptCheck } from "./adapt";
import { addDays } from "./dates";
import type { ISODate, PlannedSession, SessionStatus } from "./types";

// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON: ISODate = "2026-12-07";
const D = (i: number): ISODate => addDays(MON, i); // 0 = lunes … 6 = domingo

const session = (date: ISODate, status: SessionStatus, extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date,
  sportId: "swimming",
  durationMin: 45,
  intensity: "moderate",
  status,
  ...extra,
});

const NO_ADAPT = { adapt: false, reasons: [] };

describe("adaptCheck — una adaptación como máximo por día", () => {
  it("no adapta si el plan se creó hoy, aunque haya sesiones pendientes", () => {
    const result = adaptCheck({
      planDay: D(2),
      today: D(2),
      sessions: [session(D(2), "pending"), session(D(1), "skipped")],
      trainedDates: [D(1)],
    });
    expect(result).toEqual(NO_ADAPT);
  });

  it("no adapta si planDay es posterior a hoy (reloj o zona horaria desfasados)", () => {
    const result = adaptCheck({
      planDay: D(3),
      today: D(2),
      sessions: [session(D(2), "skipped")],
      trainedDates: [D(2)],
    });
    expect(result).toEqual(NO_ADAPT);
  });

  it("no adapta si el plan es de ayer pero no pasó nada relevante", () => {
    const result = adaptCheck({ planDay: D(1), today: D(2), sessions: [], trainedDates: [] });
    expect(result).toEqual(NO_ADAPT);
  });
});

describe("adaptCheck — sesión no hecha (missed)", () => {
  it("adapta por 'missed' si ayer quedó una sesión pendiente que nunca se hizo", () => {
    const result = adaptCheck({
      planDay: D(1),
      today: D(2),
      sessions: [session(D(1), "pending"), session(D(3), "pending")],
      trainedDates: [],
    });
    expect(result).toEqual({ adapt: true, reasons: ["missed"] });
  });

  it("adapta por 'missed' si ayer una sesión se marcó como saltada", () => {
    const result = adaptCheck({
      planDay: D(1),
      today: D(2),
      sessions: [session(D(1), "skipped")],
      trainedDates: [],
    });
    expect(result).toEqual({ adapt: true, reasons: ["missed"] });
  });

  it("no adapta si la sesión de ayer se hizo y coincide con el día entrenado", () => {
    const result = adaptCheck({
      planDay: D(1),
      today: D(2),
      sessions: [session(D(1), "done")],
      trainedDates: [D(1)],
    });
    expect(result).toEqual(NO_ADAPT);
  });

  it("ignora las sesiones con estado 'moved' dentro de la ventana", () => {
    const result = adaptCheck({
      planDay: D(1),
      today: D(2),
      sessions: [session(D(1), "moved")],
      trainedDates: [],
    });
    expect(result).toEqual(NO_ADAPT);
  });

  it("reporta 'missed' una sola vez aunque haya varias sesiones fallidas", () => {
    const result = adaptCheck({
      planDay: D(0),
      today: D(3),
      sessions: [session(D(0), "pending"), session(D(1), "skipped"), session(D(2), "pending")],
      trainedDates: [],
    });
    expect(result).toEqual({ adapt: true, reasons: ["missed"] });
  });
});

describe("adaptCheck — entrenó fuera del plan (extra_day)", () => {
  it("adapta por 'extra_day' si ayer entrenó un día sin sesión planificada", () => {
    const result = adaptCheck({
      planDay: D(1),
      today: D(2),
      sessions: [session(D(3), "pending")],
      trainedDates: [D(1)],
    });
    expect(result).toEqual({ adapt: true, reasons: ["extra_day"] });
  });

  it("adapta solo por 'extra_day' si entrenó un día cuya única sesión estaba saltada", () => {
    // Ese día sí entrenó (otra cosa): no es 'missed', pero el entrenamiento quedó fuera del plan.
    const result = adaptCheck({
      planDay: D(1),
      today: D(2),
      sessions: [session(D(1), "skipped")],
      trainedDates: [D(1)],
    });
    expect(result).toEqual({ adapt: true, reasons: ["extra_day"] });
  });

  it("no adapta si ese día hay una sesión pendiente pero sí entrenó (solo faltó marcarla)", () => {
    // Decisión del dueño del flujo (honestidad): no se le dice "faltaste" a quien entrenó ese día.
    const result = adaptCheck({
      planDay: D(1),
      today: D(2),
      sessions: [session(D(1), "pending")],
      trainedDates: [D(1)],
    });
    expect(result).toEqual(NO_ADAPT);
  });

  it("reporta 'extra_day' una sola vez aunque haya varios días extra o fechas repetidas", () => {
    const result = adaptCheck({
      planDay: D(0),
      today: D(3),
      sessions: [],
      trainedDates: [D(0), D(1), D(1), D(2)],
    });
    expect(result).toEqual({ adapt: true, reasons: ["extra_day"] });
  });
});

describe("adaptCheck — ambas razones", () => {
  it("entrega 'missed' antes que 'extra_day' cuando ocurren ambas", () => {
    const result = adaptCheck({
      planDay: D(0),
      today: D(2),
      sessions: [session(D(1), "skipped")],
      trainedDates: [D(0)],
    });
    expect(result).toEqual({ adapt: true, reasons: ["missed", "extra_day"] });
  });

  it("mantiene el orden aunque el día extra sea anterior a la sesión fallida", () => {
    const result = adaptCheck({
      planDay: D(0),
      today: D(3),
      sessions: [session(D(2), "pending")],
      trainedDates: [D(0)],
    });
    expect(result.reasons).toEqual(["missed", "extra_day"]);
    expect(result.adapt).toBe(true);
  });
});

describe("adaptCheck — ventana [planDay, today)", () => {
  it("ignora sesiones fallidas y días entrenados anteriores a planDay", () => {
    const result = adaptCheck({
      planDay: D(2),
      today: D(3),
      sessions: [session(D(0), "skipped"), session(D(1), "pending")],
      trainedDates: [D(0)],
    });
    expect(result).toEqual(NO_ADAPT);
  });

  it("incluye el propio planDay en la ventana", () => {
    const result = adaptCheck({
      planDay: D(2),
      today: D(3),
      sessions: [session(D(2), "pending")],
      trainedDates: [],
    });
    expect(result).toEqual({ adapt: true, reasons: ["missed"] });
  });

  it("ignora la sesión pendiente de hoy (todavía se puede hacer)", () => {
    const result = adaptCheck({
      planDay: D(1),
      today: D(2),
      sessions: [session(D(2), "pending"), session(D(2), "skipped")],
      trainedDates: [],
    });
    expect(result).toEqual(NO_ADAPT);
  });

  it("ignora el entrenamiento extra de hoy y los días futuros", () => {
    const result = adaptCheck({
      planDay: D(1),
      today: D(2),
      sessions: [session(D(4), "skipped")],
      trainedDates: [D(2), D(3)],
    });
    expect(result).toEqual(NO_ADAPT);
  });

  it("revisa toda la ventana cuando el plan es de hace 3 días", () => {
    const sessions = [
      session(D(1), "done"),
      session(D(2), "done"),
      session(D(3), "skipped"),
      session(D(4), "pending"),
    ];
    const result = adaptCheck({
      planDay: D(1),
      today: D(4),
      sessions,
      trainedDates: [D(1), D(2)],
    });
    expect(result).toEqual({ adapt: true, reasons: ["missed"] });
  });

  it("no adapta si en una ventana de 3 días todo se cumplió", () => {
    const result = adaptCheck({
      planDay: D(1),
      today: D(4),
      sessions: [session(D(1), "done"), session(D(3), "done"), session(D(4), "pending")],
      trainedDates: [D(1), D(3)],
    });
    expect(result).toEqual(NO_ADAPT);
  });

  it("detecta un día extra al inicio de una ventana de varios días", () => {
    const result = adaptCheck({
      planDay: D(1),
      today: D(4),
      sessions: [session(D(2), "done")],
      trainedDates: [D(1), D(2)],
    });
    expect(result).toEqual({ adapt: true, reasons: ["extra_day"] });
  });

  it("con weekStart, la ventana nunca empieza antes del lunes (p. ej., si cambió la zona horaria)", () => {
    const sunday = addDays(MON, -1);
    // planDay quedó en el domingo anterior: el registro de ese domingo no es un "día extra" de esta semana.
    expect(adaptCheck({ planDay: sunday, today: D(1), weekStart: MON, sessions: [session(MON, "done")], trainedDates: [sunday, MON] })).toEqual(
      NO_ADAPT,
    );
    // Sin weekStart se mira desde planDay (comportamiento base).
    expect(adaptCheck({ planDay: sunday, today: D(1), sessions: [session(MON, "done")], trainedDates: [sunday, MON] }).reasons).toEqual([
      "extra_day",
    ]);
  });

  it("una sesión movida no cubre el día: si ese día entrenó, cuenta como día extra", () => {
    expect(adaptCheck({ planDay: D(1), today: D(2), sessions: [session(D(1), "moved")], trainedDates: [D(1)] }).reasons).toEqual(["extra_day"]);
  });

  it("una sesión hecha sin registro ese día no hace adaptar", () => {
    expect(adaptCheck({ planDay: D(1), today: D(2), sessions: [session(D(1), "done")], trainedDates: [] })).toEqual(NO_ADAPT);
  });

  it("cruza el cambio de mes y año: plan del 31 de diciembre, hoy 1 de enero con día extra", () => {
    const result = adaptCheck({
      planDay: "2026-12-31",
      today: "2027-01-01",
      sessions: [],
      trainedDates: ["2026-12-31"],
    });
    expect(result).toEqual({ adapt: true, reasons: ["extra_day"] });
  });
});

describe("adaptCheck — fechas inválidas", () => {
  const sessions = [session(D(1), "skipped")];
  const trainedDates = [D(1)];

  it.each([
    ["planDay vacío", "", D(2)],
    ["planDay con formato no ISO", "08/12/2026", D(2)],
    ["planDay imposible", "2026-02-30", D(2)],
    ["today vacío", D(1), ""],
    ["today con texto", D(1), "hoy"],
  ])("no adapta si %s", (_label, planDay, today) => {
    expect(adaptCheck({ planDay, today, sessions, trainedDates })).toEqual(NO_ADAPT);
  });
});
