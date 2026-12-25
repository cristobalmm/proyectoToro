import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import { generatePlanV2, PLAN_V2, recentMaxBySport, roundedSpikeCap, spikeCap, validatePlanV2 } from "./planner";
import type { GeneratePlanV2Input, PlanContextV2, PlanValidationV2 } from "./planner";
import type { PlannedSession, SessionLog } from "./types";

// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const WEEK = datesOfWeek(MON);
const PREV_SUN = addDays(MON, -1);

const context = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({
  weekStart: MON,
  fromDate: MON,
  availableDates: WEEK,
  ...extra,
});
const session = (date: string, sportId = "swimming", durationMin = 45, extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date, sportId, durationMin, intensity: "moderate", status: "pending", ...extra,
});
const log = (date: string, sportId: string, durationMin: number): SessionLog => ({ date, sportId, durationMin, source: "manual" });

const SPORTS = [
  { sportId: "swimming", typicalDurationMin: 45 },
  { sportId: "tennis", typicalDurationMin: 60 },
];
const SWIM_ONLY = [{ sportId: "swimming", typicalDurationMin: 60 }];

type GenOverrides = Partial<Omit<GeneratePlanV2Input, "context">> & { context?: Partial<PlanContextV2> };
const gen = (o: GenOverrides = {}) =>
  generatePlanV2({ targetDays: 3, sports: SPORTS, ...o, context: context(o.context) });

const blockRules = (r: PlanValidationV2) => r.blocks.map((b) => b.rule);
const warnRules = (r: PlanValidationV2) => r.warnings.map((w) => w.rule);
const isClean = (r: PlanValidationV2) => r.ok && r.blocks.length === 0 && r.warnings.length === 0;
const dayIndex = (d: string) => Math.round((Date.parse(d) - Date.parse(MON)) / 864e5);
const count = (xs: PlannedSession[], sportId: string) => xs.filter((s) => s.sportId === sportId).length;
const hardOf = (xs: PlannedSession[]) => xs.filter((s) => s.intensity === "hard");

/** Reglas de intensidad que toda sesión nueva debe cumplir (paso 5 de la spec). */
function expectIntensityRules(fresh: PlannedSession[], existing: PlannedSession[], prevHardDate: string | null = null) {
  const active = existing.filter((s) => s.status === "pending" || s.status === "done");
  const hardDates = new Set([...hardOf(active), ...hardOf(fresh)].map((s) => s.date));
  if (prevHardDate) hardDates.add(prevHardDate);
  for (const s of fresh) {
    if (s.intensity === "hard") {
      expect(hardDates.has(addDays(s.date, -1)), `exigente pegada (día anterior) el ${s.date}`).toBe(false);
      expect(hardDates.has(addDays(s.date, 1)), `exigente pegada (día siguiente) el ${s.date}`).toBe(false);
    } else if (hardDates.has(addDays(s.date, -1))) {
      expect(s.intensity, `el ${s.date} viene después de una exigente`).toBe("easy");
    }
  }
}

describe("PLAN_V2 — constantes", () => {
  it("expone los parámetros del motor v2 de la especificación", () => {
    expect(PLAN_V2).toMatchObject({ HARD_EVERY: 3, SPIKE_FACTOR: 1.1, RECENT_DAYS: 30, MIN_REST_DAYS: 1 });
  });
});

describe("recentMaxBySport", () => {
  it("devuelve la sesión más larga de cada deporte en los 30 días previos", () => {
    const logs = [
      log("2026-11-20", "swimming", 40),
      log("2026-11-25", "swimming", 55),
      log("2026-12-01", "tennis", 90),
      log("2026-12-03", "tennis", 60),
    ];
    expect(recentMaxBySport(logs, MON)).toEqual({ swimming: 55, tennis: 90 });
  });

  it("incluye el día fromDate − 30 y excluye fromDate y lo posterior", () => {
    const logs = [
      log(addDays(MON, -30), "swimming", 50), // borde inferior: entra
      log(addDays(MON, -31), "swimming", 200), // fuera de la ventana
      log(MON, "swimming", 300), // fromDate: no entra
      log(addDays(MON, 2), "tennis", 100), // futuro: no entra
    ];
    expect(recentMaxBySport(logs, MON)).toEqual({ swimming: 50 });
  });

  it("ignora registros inválidos (duración 0, negativa, NaN o sobre el máximo)", () => {
    const logs = [
      log("2026-12-01", "swimming", 0),
      log("2026-12-01", "swimming", -20),
      log("2026-12-02", "swimming", Number.NaN),
      log("2026-12-02", "swimming", 601),
      log("2026-12-03", "swimming", 35),
      log("2026-12-04", "tennis", Number.POSITIVE_INFINITY),
    ];
    expect(recentMaxBySport(logs, MON)).toEqual({ swimming: 35 });
  });

  it("sin registros en la ventana devuelve un objeto vacío", () => {
    expect(recentMaxBySport([], MON)).toEqual({});
    expect(recentMaxBySport([log("2026-01-01", "swimming", 45)], MON)).toEqual({});
  });
});

describe("generatePlanV2 — frecuencia (días por semana)", () => {
  it("planifica exactamente los días que pide la meta, aunque haya 7 días disponibles", () => {
    const r = gen({ targetDays: 3 });
    expect(r.sessions).toHaveLength(3);
    expect(r.shortBy).toBe(0);
  });

  it("los horarios disponibles son opciones: con meta 1 planifica solo 1 sesión", () => {
    expect(gen({ targetDays: 1 }).sessions).toHaveLength(1);
  });

  it("devuelve solo sesiones nuevas, pendientes, en días distintos y ordenadas por fecha", () => {
    const existing = [session(D(0), "swimming", 45, { status: "done" })];
    const { sessions } = gen({ targetDays: 4, existingSessions: existing, context: { fromDate: D(1) } });
    expect(sessions).toHaveLength(3);
    expect(sessions.every((s) => s.status === "pending")).toBe(true);
    expect(new Set(sessions.map((s) => s.date)).size).toBe(sessions.length);
    expect(sessions.map((s) => s.date)).toEqual([...sessions.map((s) => s.date)].sort());
    expect(sessions.some((s) => s.date === D(0))).toBe(false);
  });

  it("descuenta las sesiones existentes pendientes y hechas", () => {
    const existing = [session(D(0), "swimming", 45, { status: "done" }), session(D(3), "tennis", 60)];
    const { sessions } = gen({ targetDays: 4, existingSessions: existing });
    expect(sessions).toHaveLength(2);
    expect(sessions.some((s) => s.date === D(0) || s.date === D(3))).toBe(false);
  });

  it("las sesiones omitidas no cuentan como día cubierto, pero su día no se vuelve a ocupar", () => {
    const existing = [session(D(0), "swimming", 45, { status: "skipped" })];
    const { sessions } = gen({ targetDays: 3, existingSessions: existing });
    expect(sessions).toHaveLength(3);
    expect(sessions.some((s) => s.date === D(0))).toBe(false);
  });

  it("los días con registro (trainedDates) cuentan como cubiertos aunque no estén en el plan", () => {
    const r = gen({ targetDays: 4, trainedDates: [D(0), D(1)], context: { fromDate: D(2) } });
    expect(r.sessions).toHaveLength(2);
    expect(r.shortBy).toBe(0);
  });

  // ADR 0017 §4 ("si faltaste, intenta reubicar"): una pendiente de un día ya pasado se faltó, así que no cubre la meta.
  it("una sesión pendiente de un día que ya pasó no cuenta como día cubierto", () => {
    const existing = [session(D(0))];
    const r = gen({ targetDays: 3, existingSessions: existing, context: { fromDate: D(2) } });
    expect(r.sessions).toHaveLength(3);
    expect(r.shortBy).toBe(0);
  });

  it("las pendientes ya pasadas igual ocupan su día: el plan conserva un día de descanso", () => {
    const c = { fromDate: D(3) };
    const existing = [session(D(0), "swimming", 45, { status: "done" }), session(D(1)), session(D(2))];
    const r = gen({ targetDays: 7, existingSessions: existing, context: c });
    expect(isClean(validatePlanV2([...existing, ...r.sessions], context(c)))).toBe(true);
  });

  it("un día con sesión hecha y registro cuenta una sola vez", () => {
    const existing = [session(D(0), "swimming", 45, { status: "done" })];
    const r = gen({ targetDays: 3, existingSessions: existing, trainedDates: [D(0)], context: { fromDate: D(1) } });
    expect(r.sessions).toHaveLength(2);
  });

  it("ignora registros y sesiones de otras semanas", () => {
    const existing = [session(addDays(MON, 7), "swimming", 45, { status: "done" }), session(PREV_SUN, "tennis", 60, { status: "done" })];
    const r = gen({ targetDays: 3, existingSessions: existing, trainedDates: [PREV_SUN, addDays(MON, 8)] });
    expect(r.sessions).toHaveLength(3);
    expect(r.sessions.every((s) => WEEK.includes(s.date))).toBe(true);
  });

  it("si la meta ya está cumplida no planifica nada y no falta nada", () => {
    const existing = [D(0), D(2), D(4)].map((d) => session(d, "swimming", 45, { status: "done" }));
    expect(gen({ targetDays: 3, existingSessions: existing, context: { fromDate: D(5) } })).toEqual({ sessions: [], shortBy: 0 });
    expect(gen({ targetDays: 2, existingSessions: existing, context: { fromDate: D(5) } })).toEqual({ sessions: [], shortBy: 0 });
  });

  it.each([0, 8, 2.5, -1, Number.NaN])("con targetDays inválido (%s) devuelve [] y shortBy 0", (targetDays) => {
    expect(gen({ targetDays })).toEqual({ sessions: [], shortBy: 0 });
  });

  it("sin deportes no planifica nada y dice cuántos días faltan", () => {
    expect(gen({ targetDays: 3, sports: [] })).toEqual({ sessions: [], shortBy: 3 });
  });
});

describe("generatePlanV2 — elección de días", () => {
  it("solo usa días disponibles desde fromDate y dentro de la semana", () => {
    const { sessions } = gen({
      targetDays: 5,
      context: { fromDate: D(2), availableDates: [D(0), D(1), D(2), D(4), D(6), addDays(MON, 7), addDays(MON, 9)] },
    });
    expect(sessions.map((s) => s.date)).toEqual([D(2), D(4), D(6)]);
  });

  it("meta 3 con toda la semana libre: separa las sesiones (nunca en días seguidos)", () => {
    const days = gen({ targetDays: 3 }).sessions.map((s) => dayIndex(s.date));
    expect(days).toHaveLength(3);
    for (let i = 1; i < days.length; i++) expect(days[i]! - days[i - 1]!).toBeGreaterThanOrEqual(2);
  });

  it("separa también respecto de los días ya ocupados", () => {
    // Lunes hecho; quedan 2 sesiones de martes a domingo: ninguna el martes (pegada al lunes) ni pegadas entre sí.
    const existing = [session(D(0), "swimming", 45, { status: "done" })];
    const days = gen({ targetDays: 3, existingSessions: existing, context: { fromDate: D(1) } }).sessions.map((s) => dayIndex(s.date));
    expect(days).toHaveLength(2);
    const all = [0, ...days].sort((a, b) => a - b);
    for (let i = 1; i < all.length; i++) expect(all[i]! - all[i - 1]!).toBeGreaterThanOrEqual(2);
  });

  it("con disponibilidad salteada evita días seguidos cuando hay alternativa", () => {
    const days = gen({ targetDays: 2, context: { availableDates: [D(0), D(1), D(4), D(5)] } }).sessions.map((s) => dayIndex(s.date));
    expect(days).toHaveLength(2);
    expect(days[1]! - days[0]!).toBeGreaterThanOrEqual(2);
  });

  it("meta 7 con todo disponible: deja un día de descanso y lo informa en shortBy", () => {
    const r = gen({ targetDays: 7 });
    expect(r.sessions).toHaveLength(6);
    expect(r.shortBy).toBe(1);
    expect(isClean(validatePlanV2(r.sessions, context()))).toBe(true);
  });

  it("la capacidad descuenta los días ya ocupados de la semana", () => {
    // Lunes y martes hechos: capacidad = 7 − 1 − 2 = 4, aunque falten 5 días para la meta.
    const existing = [D(0), D(1)].map((d) => session(d, "swimming", 45, { status: "done" }));
    const r = gen({ targetDays: 7, existingSessions: existing, context: { fromDate: D(2) } });
    expect(r.sessions).toHaveLength(4);
    expect(r.shortBy).toBe(1);
    expect(isClean(validatePlanV2([...existing, ...r.sessions], context({ fromDate: D(2) })))).toBe(true);
  });

  it("con pocos días disponibles planifica los que hay y dice honestamente cuántos faltan", () => {
    const r = gen({ targetDays: 4, context: { availableDates: [D(1), D(3)] } });
    expect(r.sessions.map((s) => s.date)).toEqual([D(1), D(3)]);
    expect(r.shortBy).toBe(2);
  });

  it("shortBy descuenta lo ya cubierto", () => {
    const existing = [session(D(0), "swimming", 45, { status: "done" })];
    const r = gen({ targetDays: 4, existingSessions: existing, context: { fromDate: D(1), availableDates: [D(3)] } });
    expect(r.sessions).toHaveLength(1);
    expect(r.shortBy).toBe(2);
  });

  it("si fromDate es después del domingo no planifica nada y falta toda la meta pendiente", () => {
    expect(gen({ targetDays: 3, context: { fromDate: addDays(MON, 7) } })).toEqual({ sessions: [], shortBy: 3 });
  });
});

describe("generatePlanV2 — deportes (foco y rotación)", () => {
  const THREE = [...SPORTS, { sportId: "running", typicalDurationMin: 30 }];

  it("con foco y otro deporte, el foco recibe k − floor(k/3) sesiones (k = 3 → 2)", () => {
    const { sessions } = gen({ targetDays: 3, focusSportId: "tennis" });
    expect(count(sessions, "tennis")).toBe(2);
    expect(count(sessions, "swimming")).toBe(1);
  });

  it("con foco y k = 4, el foco recibe 3 sesiones", () => {
    const { sessions } = gen({ targetDays: 4, focusSportId: "tennis" });
    expect(count(sessions, "tennis")).toBe(3);
    expect(count(sessions, "swimming")).toBe(1);
  });

  it("con foco y k = 6, el foco recibe 4 y los demás rotan en orden de preferencia", () => {
    const { sessions } = gen({ targetDays: 6, sports: THREE, focusSportId: "running" });
    expect(sessions).toHaveLength(6);
    expect(count(sessions, "running")).toBe(4);
    expect(count(sessions, "swimming")).toBe(1);
    expect(count(sessions, "tennis")).toBe(1);
  });

  it("la sesión que no es del foco va al primer deporte en orden de preferencia", () => {
    const { sessions } = gen({ targetDays: 3, sports: THREE, focusSportId: "running" });
    expect(count(sessions, "running")).toBe(2);
    expect(count(sessions, "swimming")).toBe(1);
    expect(count(sessions, "tennis")).toBe(0);
  });

  it("con k = 1 y foco, la única sesión es del foco", () => {
    expect(gen({ targetDays: 1, focusSportId: "tennis" }).sessions.map((s) => s.sportId)).toEqual(["tennis"]);
  });

  it("sin foco rota todos los deportes en orden de preferencia", () => {
    const three = gen({ targetDays: 3, sports: THREE }).sessions;
    expect([count(three, "swimming"), count(three, "tennis"), count(three, "running")]).toEqual([1, 1, 1]);
    const four = gen({ targetDays: 4, sports: THREE }).sessions;
    expect([count(four, "swimming"), count(four, "tennis"), count(four, "running")]).toEqual([2, 1, 1]);
  });

  it("un foco que no está entre los deportes se ignora (rotación normal)", () => {
    const { sessions } = gen({ targetDays: 4, focusSportId: "padel" });
    expect(count(sessions, "swimming")).toBe(2);
    expect(count(sessions, "tennis")).toBe(2);
    expect(count(sessions, "padel")).toBe(0);
  });
});

describe("generatePlanV2 — días fuera de casa", () => {
  const placeBoundSports = ["swimming", "tennis"];

  it("un deporte con lugar nunca cae en un día fuera de casa", () => {
    const away = [D(0), D(3), D(6)];
    const c = { awayDates: away, placeBoundSports };
    const r = gen({ targetDays: 3, sports: SWIM_ONLY, context: c });
    expect(r.sessions).toHaveLength(3);
    expect(r.sessions.filter((s) => away.includes(s.date))).toEqual([]);
    expect(isClean(validatePlanV2(r.sessions, context(c)))).toBe(true);
  });

  it("solo usa días fuera donde se permite el deporte (awayAllowedSports)", () => {
    const c = {
      awayDates: WEEK.slice(1),
      placeBoundSports,
      awayAllowedSports: { [D(2)]: ["swimming"], [D(4)]: ["swimming"] },
    };
    const r = gen({ targetDays: 3, sports: SWIM_ONLY, context: c });
    expect(r.sessions.map((s) => s.date)).toEqual([D(0), D(2), D(4)]);
    expect(r.shortBy).toBe(0);
  });

  it("si todos los días disponibles son fuera y solo hay deportes con lugar, no planifica nada", () => {
    const r = gen({ targetDays: 3, context: { awayDates: WEEK, placeBoundSports } });
    expect(r).toEqual({ sessions: [], shortBy: 3 });
  });

  it("reasigna deportes: en días fuera solo va el deporte sin lugar, aunque el foco necesite piscina", () => {
    const away = [D(3), D(4), D(5), D(6)];
    const c = { awayDates: away, placeBoundSports };
    const sports = [{ sportId: "swimming", typicalDurationMin: 45 }, { sportId: "running", typicalDurationMin: 30 }];
    const r = gen({ targetDays: 3, sports, focusSportId: "swimming", context: c });
    expect(r.sessions).toHaveLength(3);
    for (const s of r.sessions) if (away.includes(s.date)) expect(s.sportId).toBe("running");
    expect(blockRules(validatePlanV2(r.sessions, context(c)))).not.toContain("away_from_home");
    expect(isClean(validatePlanV2(r.sessions, context(c)))).toBe(true);
  });
});

describe("generatePlanV2 — intensidad", () => {
  it("con 3 sesiones nuevas y nada exigente previo, exactamente una es exigente", () => {
    expect(hardOf(gen({ targetDays: 3 }).sessions)).toHaveLength(1);
  });

  it("con menos de 3 sesiones activas no hay sesiones exigentes", () => {
    expect(hardOf(gen({ targetDays: 2 }).sessions)).toHaveLength(0);
    expect(hardOf(gen({ targetDays: 1 }).sessions)).toHaveLength(0);
  });

  it("con 6 sesiones hay como máximo 2 exigentes y nunca en días seguidos", () => {
    const { sessions } = gen({ targetDays: 6 });
    expect(hardOf(sessions)).toHaveLength(2);
    expectIntensityRules(sessions, []);
  });

  it("sin foco, la exigente es la primera sesión por fecha que la admite", () => {
    const { sessions } = gen({ targetDays: 3, sports: SWIM_ONLY, context: { availableDates: [D(0), D(2), D(4)] } });
    expect(sessions.map((s) => [s.date, s.intensity, s.purpose])).toEqual([
      [D(0), "hard", "quality"],
      [D(2), "moderate", "base"],
      [D(4), "moderate", "base"],
    ]);
  });

  it("las exigentes existentes descuentan del cupo (floor(activas/3) − exigentes existentes)", () => {
    const existing = [session(D(0), "swimming", 60, { status: "done", intensity: "hard" })];
    const { sessions } = gen({ targetDays: 3, existingSessions: existing, context: { fromDate: D(1) } });
    expect(sessions).toHaveLength(2);
    expect(hardOf(sessions)).toHaveLength(0);
  });

  it("con foco, la exigente es del deporte foco", () => {
    const three = gen({ targetDays: 3, focusSportId: "tennis" }).sessions;
    expect(hardOf(three).map((s) => s.sportId)).toEqual(["tennis"]);
    const six = gen({ targetDays: 6, focusSportId: "swimming" }).sessions;
    expect(hardOf(six).length).toBeGreaterThan(0);
    expect(hardOf(six).every((s) => s.sportId === "swimming")).toBe(true);
  });

  it("nunca pone una exigente en un día de noHardDates", () => {
    expect(hardOf(gen({ targetDays: 6, context: { noHardDates: WEEK } }).sessions)).toHaveLength(0);
    const { sessions } = gen({ targetDays: 3, context: { noHardDates: [D(0)] } });
    expect(hardOf(sessions)).toHaveLength(1);
    expect(hardOf(sessions)[0]!.date).not.toBe(D(0));
  });

  it("si el domingo anterior fue exigente (prevHardDate), el lunes es suave de recuperación", () => {
    const { sessions } = gen({
      targetDays: 3,
      sports: SWIM_ONLY,
      context: { availableDates: [D(0), D(2), D(4)], prevHardDate: PREV_SUN },
    });
    expect(sessions.map((s) => [s.date, s.intensity, s.purpose])).toEqual([
      [D(0), "easy", "recovery"],
      [D(2), "hard", "quality"],
      [D(4), "moderate", "base"],
    ]);
  });

  it("el día después de una exigente existente la sesión nueva es suave y ninguna nueva exigente queda pegada", () => {
    const existing = [session(D(2), "swimming", 45, { intensity: "hard" })];
    const { sessions } = gen({
      targetDays: 4,
      sports: SWIM_ONLY,
      existingSessions: existing,
      context: { availableDates: [D(1), D(2), D(3), D(5)] },
    });
    expect(sessions.map((s) => s.date)).toEqual([D(1), D(3), D(5)]);
    expect(sessions.find((s) => s.date === D(3))).toMatchObject({ intensity: "easy", purpose: "recovery" });
    expect(hardOf(sessions)).toHaveLength(0); // floor(4/3) − 1 = 0
    expectIntensityRules(sessions, existing);
  });

  it("con cupo disponible, una exigente nueva no queda junto a una existente", () => {
    const existing = [
      session(D(0), "swimming", 45, { status: "done" }),
      session(D(1), "swimming", 45, { status: "done", intensity: "hard" }),
    ];
    const { sessions } = gen({ targetDays: 6, sports: SWIM_ONLY, existingSessions: existing, context: { fromDate: D(2) } });
    expect(sessions).toHaveLength(4);
    expect(hardOf(sessions)).toHaveLength(1); // floor(6/3) − 1
    expect(hardOf(sessions)[0]!.date).not.toBe(D(2));
    expectIntensityRules(sessions, existing);
  });

  it("el propósito corresponde a la intensidad: quality ↔ hard, recovery ↔ easy, base/long ↔ no exigente", () => {
    const { sessions } = gen({ targetDays: 6, focusSportId: "swimming", context: { recentMaxMin: { swimming: 100 } } });
    for (const s of sessions) {
      expect(["base", "long", "quality", "recovery"]).toContain(s.purpose);
      if (s.intensity === "hard") expect(s.purpose).toBe("quality");
      if (s.purpose === "quality") expect(s.intensity).toBe("hard");
      if (s.purpose === "recovery") expect(s.intensity).toBe("easy");
      if (s.purpose === "base") expect(s.intensity).toBe("moderate");
      if (s.purpose === "long") expect(s.intensity).not.toBe("hard");
    }
  });
});

describe("generatePlanV2 — duración y progresión", () => {
  it("usa la duración típica redondeada", () => {
    const { sessions } = gen({ targetDays: 2, sports: [{ sportId: "swimming", typicalDurationMin: 44.6 }] });
    expect(sessions.map((s) => s.durationMin)).toEqual([45, 45]);
  });

  it("limita la duración típica al tope diario (180)", () => {
    const { sessions } = gen({ targetDays: 2, sports: [{ sportId: "swimming", typicalDurationMin: 250 }] });
    expect(sessions.map((s) => s.durationMin)).toEqual([180, 180]);
  });

  it("con máximo reciente, ninguna sesión supera el tope redondeado hacia abajo a múltiplo de 5 (ADR 0026)", () => {
    const { sessions } = gen({
      targetDays: 3,
      sports: [{ sportId: "running", typicalDurationMin: 60 }],
      context: { recentMaxMin: { running: 40 } },
    });
    expect(sessions.map((s) => s.durationMin)).toEqual([40, 40, 40]); // tope 44 → 40
  });

  it("el tope por máximo reciente es por deporte", () => {
    const sports = [{ sportId: "running", typicalDurationMin: 45 }, { sportId: "tennis", typicalDurationMin: 60 }];
    const { sessions } = gen({ targetDays: 4, sports, context: { recentMaxMin: { running: 30 } } });
    for (const s of sessions) expect(s.durationMin).toBe(s.sportId === "running" ? 30 : 60);
  });

  it("un máximo reciente de 0 se ignora", () => {
    const { sessions } = gen({ targetDays: 2, sports: SWIM_ONLY, context: { recentMaxMin: { swimming: 0 } } });
    expect(sessions.map((s) => s.durationMin)).toEqual([60, 60]);
  });

  it("sin foco no hay sesión larga aunque el tope lo permita", () => {
    const { sessions } = gen({ targetDays: 3, sports: SWIM_ONLY, context: { recentMaxMin: { swimming: 100 } } });
    expect(sessions.some((s) => s.purpose === "long")).toBe(false);
    expect(sessions.map((s) => s.durationMin)).toEqual([60, 60, 60]);
  });

  it("con foco y máximo reciente, UNA sesión del foco es larga: min(cap, 180, típica × 1,25) en la fecha base más tardía", () => {
    const { sessions } = gen({ targetDays: 3, sports: SWIM_ONLY, focusSportId: "swimming", context: { recentMaxMin: { swimming: 100 } } });
    const long = sessions.filter((s) => s.purpose === "long");
    expect(long).toHaveLength(1);
    expect(long[0]!.durationMin).toBe(75); // típica 60 × 1,25 (el tope de 110 no se alcanza)
    const latestNonHard = sessions.filter((s) => s.sportId === "swimming" && s.intensity !== "hard").at(-1)!;
    expect(long[0]!.date).toBe(latestNonHard.date);
    for (const s of sessions) if (s.purpose !== "long") expect(s.durationMin).toBe(60);
  });

  it("la sesión larga nunca supera 180 minutos", () => {
    const { sessions } = gen({
      targetDays: 3,
      sports: [{ sportId: "swimming", typicalDurationMin: 160 }],
      focusSportId: "swimming",
      context: { recentMaxMin: { swimming: 200 } },
    });
    expect(sessions.filter((s) => s.purpose === "long").map((s) => s.durationMin)).toEqual([180]);
  });

  it("si el tope no supera la duración base, no hay sesión larga y todas quedan en el tope", () => {
    const { sessions } = gen({ targetDays: 3, sports: SWIM_ONLY, focusSportId: "swimming", context: { recentMaxMin: { swimming: 50 } } });
    expect(sessions.some((s) => s.purpose === "long")).toBe(false);
    expect(sessions.map((s) => s.durationMin)).toEqual([55, 55, 55]);
  });

  it("solo el foco progresa: otro deporte con máximo reciente no recibe sesión larga", () => {
    const { sessions } = gen({ targetDays: 4, focusSportId: "tennis", context: { recentMaxMin: { swimming: 100 } } });
    expect(sessions.some((s) => s.purpose === "long")).toBe(false);
  });

  it("el plan con sesión larga no genera advertencia de aumento brusco", () => {
    const c = { recentMaxMin: { swimming: 100 } };
    const { sessions } = gen({ targetDays: 3, sports: SWIM_ONLY, focusSportId: "swimming", context: c });
    expect(isClean(validatePlanV2(sessions, context(c)))).toBe(true);
  });
});

describe("validatePlanV2 — forma (bloqueos)", () => {
  const c = context();

  it("un plan razonable es ok, sin bloqueos ni advertencias", () => {
    const plan = [session(D(0)), session(D(2), "tennis", 60), session(D(4))];
    expect(validatePlanV2(plan, c)).toEqual({ ok: true, blocks: [], warnings: [], notices: [] });
  });

  it("una semana vacía es ok", () => {
    expect(validatePlanV2([], c)).toEqual({ ok: true, blocks: [], warnings: [], notices: [] });
  });

  it("bloquea un contexto inválido (semana que no parte en lunes o fromDate mal formado)", () => {
    for (const bad of [context({ weekStart: D(1) }), context({ fromDate: "2026-12-32" })]) {
      const r = validatePlanV2([session(D(2))], bad);
      expect(r.ok).toBe(false);
      expect(r.blocks.length).toBeGreaterThan(0);
      expect(r.blocks.every((b) => b.level === "block")).toBe(true);
    }
  });

  it("bloquea sesiones con datos inválidos e indica cuál es", () => {
    const plan = [
      session(D(0)),
      session(D(1), "swimming", 45, { intensity: "extreme" as never }),
      session(D(2), "swimming", 45, { status: "maybe" as never }),
      session("2026-02-30"),
      session(D(4), ""),
    ];
    const r = validatePlanV2(plan, c);
    expect(r.ok).toBe(false);
    const invalid = r.blocks.filter((b) => b.rule === "invalid_session");
    expect(invalid.map((b) => b.sessionIndex).sort()).toEqual([1, 2, 3, 4]);
    expect(invalid.every((b) => b.level === "block")).toBe(true);
  });

  it("bloquea sesiones fuera de la semana", () => {
    const r = validatePlanV2([session(addDays(MON, 7)), session(PREV_SUN)], c);
    expect(r.blocks.filter((b) => b.rule === "outside_week").map((b) => b.sessionIndex)).toEqual([0, 1]);
  });

  it.each([0, -10, 45.5, 301, Number.NaN])("bloquea una duración inválida (%s)", (durationMin) => {
    const r = validatePlanV2([session(D(0), "swimming", durationMin)], c);
    expect(r.ok).toBe(false);
    expect(r.blocks).toContainEqual(expect.objectContaining({ rule: "invalid_duration", level: "block", sessionIndex: 0 }));
  });

  it("bloquea una sesión pendiente en un día fuera de casa con deporte que necesita lugar", () => {
    const away = context({ awayDates: [D(2)], placeBoundSports: ["swimming"] });
    const r = validatePlanV2([session(D(2))], away);
    expect(r.ok).toBe(false);
    expect(r.blocks).toContainEqual(expect.objectContaining({ rule: "away_from_home", level: "block", sessionIndex: 0 }));
  });

  it("no bloquea fuera de casa si ese día se permite el deporte, si no necesita lugar, o si ya está hecha", () => {
    const away = context({ awayDates: [D(2), D(4)], placeBoundSports: ["swimming"], awayAllowedSports: { [D(2)]: ["swimming"] } });
    expect(isClean(validatePlanV2([session(D(2)), session(D(4), "running", 30)], away))).toBe(true);
    expect(isClean(validatePlanV2([session(D(4), "swimming", 45, { status: "done" })], away))).toBe(true);
  });

  it("lo anterior a fromDate no se revisa contra días fuera de casa", () => {
    const away = context({ fromDate: D(3), awayDates: [D(1)], placeBoundSports: ["swimming"] });
    expect(blockRules(validatePlanV2([session(D(1))], away))).not.toContain("away_from_home");
  });
});

describe("validatePlanV2 — advertencias por sesión", () => {
  it("advierte una sesión pendiente fuera de los horarios disponibles", () => {
    const r = validatePlanV2([session(D(1))], context({ availableDates: [D(0)] }));
    expect(r.ok).toBe(false);
    expect(r.blocks).toEqual([]);
    expect(r.warnings).toContainEqual(expect.objectContaining({ rule: "date_not_available", level: "warn", sessionIndex: 0 }));
  });

  it("no advierte disponibilidad de días que ya pasaron ni de sesiones hechas", () => {
    const c = context({ fromDate: D(3), availableDates: [D(4)] });
    const plan = [session(D(0), "swimming", 45, { status: "done" }), session(D(1), "tennis", 60, { status: "skipped" }), session(D(4))];
    expect(validatePlanV2(plan, c)).toEqual({ ok: true, blocks: [], warnings: [], notices: [] });
  });

  it("advierte una exigente en un día de noHardDates (pero no una moderada)", () => {
    const c = context({ noHardDates: [D(2)] });
    expect(validatePlanV2([session(D(2), "swimming", 45, { intensity: "hard" })], c).warnings).toContainEqual(
      expect.objectContaining({ rule: "no_hard_day", level: "warn", sessionIndex: 0 }),
    );
    expect(isClean(validatePlanV2([session(D(2))], c))).toBe(true);
  });

  it("advierte una sesión más de 10% más larga que el máximo reciente del deporte", () => {
    const c = context({ recentMaxMin: { running: 40 } });
    expect(isClean(validatePlanV2([session(D(0), "running", 44)], c))).toBe(true);
    const r = validatePlanV2([session(D(0), "running", 45)], c);
    expect(r.warnings).toContainEqual(expect.objectContaining({ rule: "session_spike", level: "warn", sessionIndex: 0 }));
  });

  it("sin máximo reciente del deporte no hay advertencia de aumento brusco", () => {
    const c = context({ recentMaxMin: { tennis: 30 } });
    expect(warnRules(validatePlanV2([session(D(0), "swimming", 150)], c))).not.toContain("session_spike");
  });

  it("una sesión ya hecha más larga que el máximo reciente no genera advertencia", () => {
    const c = context({ recentMaxMin: { swimming: 40 } });
    expect(warnRules(validatePlanV2([session(D(0), "swimming", 90, { status: "done" })], c))).not.toContain("session_spike");
  });
});

describe("validatePlanV2 — reglas de la semana", () => {
  const c = context();

  it("bloquea más de 2 sesiones en un día", () => {
    const r = validatePlanV2([session(D(0), "swimming", 20), session(D(0), "tennis", 20), session(D(0), "running", 20)], c);
    expect(r.blocks).toContainEqual(expect.objectContaining({ rule: "too_much_in_one_day", level: "block" }));
  });

  it("bloquea más de 180 minutos en un día", () => {
    const r = validatePlanV2([session(D(0), "swimming", 100), session(D(0), "tennis", 90)], c);
    expect(blockRules(r)).toContain("too_much_in_one_day");
    expect(isClean(validatePlanV2([session(D(0), "swimming", 90), session(D(0), "tennis", 90)], c))).toBe(true);
  });

  it("advierte dos exigentes en días seguidos", () => {
    const r = validatePlanV2([session(D(1), "swimming", 45, { intensity: "hard" }), session(D(2), "tennis", 60, { intensity: "hard" }), session(D(4)), session(D(5)), session(D(6))], c);
    expect(r.blocks).toEqual([]);
    expect(r.warnings).toContainEqual(expect.objectContaining({ rule: "hard_back_to_back", level: "warn" }));
  });

  it("considera la exigente del domingo anterior (prevHardDate) junto al lunes", () => {
    const plan = [session(D(0), "swimming", 45, { intensity: "hard" }), session(D(2)), session(D(4))];
    expect(warnRules(validatePlanV2(plan, context({ prevHardDate: PREV_SUN })))).toContain("hard_back_to_back");
    expect(isClean(validatePlanV2(plan, context({ prevHardDate: addDays(MON, -2) })))).toBe(true);
    expect(isClean(validatePlanV2(plan, context({ prevHardDate: null })))).toBe(true);
  });

  it("advierte más exigentes que floor(activas / 3)", () => {
    const twoOfThree = [session(D(0), "swimming", 45, { intensity: "hard" }), session(D(2), "swimming", 45, { intensity: "hard" }), session(D(4))];
    expect(validatePlanV2(twoOfThree, c).warnings).toContainEqual(expect.objectContaining({ rule: "too_many_hard", level: "warn" }));
    const oneOfThree = [session(D(0), "swimming", 45, { intensity: "hard" }), session(D(2)), session(D(4))];
    expect(isClean(validatePlanV2(oneOfThree, c))).toBe(true);
  });

  it("las sesiones omitidas no cuentan para el cupo de exigentes", () => {
    const plan = [
      session(D(0), "swimming", 45, { intensity: "hard" }),
      session(D(2)),
      session(D(4)),
      session(D(6), "swimming", 45, { status: "skipped", intensity: "hard" }),
    ];
    expect(warnRules(validatePlanV2(plan, c))).not.toContain("too_many_hard");
  });

  it("advierte si no queda ningún día sin sesión activa", () => {
    const r = validatePlanV2(WEEK.map((d) => session(d, "swimming", 20)), c);
    expect(r.blocks).toEqual([]);
    expect(r.warnings).toContainEqual(expect.objectContaining({ rule: "not_enough_rest_days", level: "warn" }));
  });

  it("un día con sesión omitida o movida cuenta como descanso", () => {
    const plan = [...WEEK.slice(0, 6).map((d) => session(d, "swimming", 20)), session(D(6), "swimming", 20, { status: "skipped" })];
    expect(isClean(validatePlanV2(plan, c))).toBe(true);
    plan[6] = session(D(6), "swimming", 20, { status: "moved" });
    expect(isClean(validatePlanV2(plan, c))).toBe(true);
  });

  it("ok es true solo sin bloqueos ni advertencias: con solo advertencias es false", () => {
    const r = validatePlanV2([session(D(1))], context({ availableDates: [D(0)] }));
    expect(r.blocks).toHaveLength(0);
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(r.ok).toBe(false);
  });

  it("cada advertencia y bloqueo trae un mensaje explicativo y el nivel correcto", () => {
    const plan = [
      session(D(0), "swimming", 100, { intensity: "hard" }),
      session(D(0), "tennis", 100),
      session(D(1), "swimming", 45, { intensity: "hard" }),
    ];
    const r = validatePlanV2(plan, context({ availableDates: [D(0)] }));
    expect(r.blocks.length + r.warnings.length).toBeGreaterThan(0);
    for (const b of r.blocks) expect(b).toMatchObject({ level: "block", message: expect.stringMatching(/\S/) });
    for (const w of r.warnings) expect(w).toMatchObject({ level: "warn", message: expect.stringMatching(/\S/) });
  });
});

describe("validatePlanV2 — el pasado es contexto", () => {
  it("un día ya pasado sobre el tope diario no bloquea agregar sesiones en otros días", () => {
    const c = context({ fromDate: D(2) });
    const past = [session(D(0), "swimming", 120, { status: "done" }), session(D(0), "tennis", 90, { status: "done" })];
    expect(blockRules(validatePlanV2(past, c))).not.toContain("too_much_in_one_day");
    expect(isClean(validatePlanV2([...past, session(D(3))], c))).toBe(true);
  });

  it("pero sí bloquea agregar algo al día que ya está sobre el tope", () => {
    const c = context({ fromDate: D(0) });
    const done = [session(D(0), "swimming", 120, { status: "done" }), session(D(0), "tennis", 70, { status: "done" })];
    expect(blockRules(validatePlanV2([...done, session(D(0), "running", 20)], c))).toContain("too_much_in_one_day");
  });

  it("dos exigentes seguidas ya hechas no impiden planificar sesiones moderadas", () => {
    const c = context({ fromDate: D(2) });
    const past = [session(D(0), "swimming", 45, { status: "done", intensity: "hard" }), session(D(1), "tennis", 60, { status: "done", intensity: "hard" })];
    expect(validatePlanV2([...past, session(D(3)), session(D(5))], c)).toEqual({ ok: true, blocks: [], warnings: [], notices: [] });
  });

  it("si el pasado ya tiene demasiadas exigentes, cualquier exigente futura lo empeora", () => {
    const c = context({ fromDate: D(2) });
    const past = [session(D(0), "swimming", 45, { status: "done", intensity: "hard" }), session(D(1), "tennis", 60, { status: "done", intensity: "hard" })];
    const r = validatePlanV2([...past, session(D(3), "swimming", 45, { intensity: "hard" }), session(D(5))], c);
    expect(warnRules(r)).toContain("too_many_hard");
    expect(warnRules(r)).not.toContain("hard_back_to_back"); // la futura no queda junto a otra exigente
  });

  it("una exigente futura junto a una exigente pasada empeora las exigentes seguidas", () => {
    const c = context({ fromDate: D(2) });
    const past = [session(D(0), "swimming", 45, { status: "done", intensity: "hard" }), session(D(1), "tennis", 60, { status: "done", intensity: "hard" })];
    const r = validatePlanV2([...past, session(D(2), "swimming", 45, { intensity: "hard" })], c);
    expect(warnRules(r)).toContain("hard_back_to_back");
  });

  it("prevHardDate + lunes exigente ya hecho no impide planificar el resto de la semana", () => {
    const c = context({ fromDate: D(1), prevHardDate: PREV_SUN });
    const past = [session(D(0), "swimming", 45, { status: "done", intensity: "hard" })];
    expect(warnRules(validatePlanV2(past, c))).toEqual([]);
    expect(isClean(validatePlanV2([...past, session(D(3)), session(D(5))], c))).toBe(true);
  });

  it("sin días libres por lo ya hecho, una sesión futura en un día libre restante sí se advierte", () => {
    const c = context({ fromDate: D(6) });
    const past = WEEK.slice(0, 6).map((d) => session(d, "swimming", 20, { status: "done" }));
    expect(isClean(validatePlanV2(past, c))).toBe(true);
    expect(warnRules(validatePlanV2([...past, session(D(6))], c))).toContain("not_enough_rest_days");
  });
});

describe("generatePlanV2 — lo generado pasa validatePlanV2 en casos concretos", () => {
  it("existentes (hechas, exigentes y omitidas) + generadas no tienen bloqueos ni advertencias", () => {
    const c = context({ fromDate: D(2), prevHardDate: PREV_SUN, noHardDates: [D(4)], recentMaxMin: { swimming: 50, tennis: 70 } });
    const existing = [
      session(D(0), "swimming", 45, { status: "done" }),
      session(D(1), "tennis", 60, { status: "skipped", intensity: "hard" }),
    ];
    const r = generatePlanV2({ targetDays: 5, sports: SPORTS, focusSportId: "tennis", context: c, existingSessions: existing, trainedDates: [D(0)] });
    expect(r.sessions.length).toBeGreaterThan(0);
    expect(validatePlanV2([...existing, ...r.sessions], c)).toEqual({ ok: true, blocks: [], warnings: [], notices: [] });
  });
});

describe("generatePlanV2 — propiedad: lo generado nunca agrega bloqueos ni advertencias", () => {
  // Generador pseudoaleatorio con semilla fija: si falla, el caso se puede reproducir.
  const rng = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };

  // Más casos u otra semilla: PROPERTY_RUNS=30000 PROPERTY_SEED=777 pnpm --filter @coach/core test
  const RUNS = Number(process.env.PROPERTY_RUNS ?? 300);
  const SEED = Number(process.env.PROPERTY_SEED ?? 20261207);

  it("semanas al azar con disponibilidad, calendario, sesiones existentes, máximos recientes y foco", () => {
    const r = rng(SEED);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
    const catalog = [
      { sportId: "swimming", typicalDurationMin: 45 },
      { sportId: "tennis", typicalDurationMin: 60 },
      { sportId: "padel", typicalDurationMin: 90 },
      { sportId: "running", typicalDurationMin: 30 },
      { sportId: "bodyweight", typicalDurationMin: 25 },
    ];
    const placeBoundSports = ["swimming", "tennis", "padel"];
    let checked = 0;
    let uncleanChecked = 0;

    for (let n = 0; n < RUNS; n++) {
      const base = catalog.filter(() => r() < 0.6);
      if (base.length === 0) continue;
      // Rarezas: duración típica fraccionaria o sobre 180, y deportes repetidos.
      const sports = base.map((s) => ({ ...s, typicalDurationMin: pick([s.typicalDurationMin, s.typicalDurationMin + 0.4, 200]) }));
      if (r() < 0.15) sports.push({ ...pick(sports), typicalDurationMin: 33 });
      const fromDate = addDays(MON, Math.floor(r() * 8)); // 7 = lunes siguiente (semana terminada)
      const availableDates = WEEK.filter((d) => d >= fromDate && r() < 0.7);
      if (r() < 0.2 && availableDates.length > 0) availableDates.push(pick(availableDates)); // fecha repetida
      const awayDates = WEEK.filter(() => r() < 0.2);
      const awayAllowedSports = Object.fromEntries(awayDates.filter(() => r() < 0.3).map((d) => [d, [pick(["swimming", "padel"])]]));
      const noHardDates = WEEK.filter(() => r() < 0.15);
      const prevHardDate = pick([null, null, PREV_SUN, addDays(MON, -2), addDays(MON, 2)]);
      const recentMaxMin = Object.fromEntries(sports.filter(() => r() < 0.6).map((s) => [s.sportId, pick([0, 0.5, 20, 40, 60, 90, 150, 200, 37.5])]));
      const focusSportId = r() < 0.5 ? pick(sports).sportId : pick([null, undefined, "yoga"]);

      const existing: PlannedSession[] = [];
      for (const d of WEEK) {
        if (r() >= 0.35) continue;
        const past = d < fromDate;
        const status = past ? pick(["done", "done", "skipped", "pending", "moved"] as const) : pick(["pending", "skipped", "moved"] as const);
        const sportId = pick(sports).sportId;
        const max = recentMaxMin[sportId];
        const cap = max ? Math.floor(max * 1.1) : 120;
        const durationMin = Math.max(1, Math.min(cap, pick([20, 30, 45, 60, 90])));
        const intensity = pick(["easy", "moderate", "moderate", "hard"] as const);
        existing.push(session(d, sportId, durationMin, { status, intensity }));
        // A veces, una segunda sesión el mismo día (doble jornada).
        if (r() < 0.1) existing.push(session(d, pick(sports).sportId, 20, { status, intensity: "easy" }));
      }
      const trainedDates = WEEK.filter((d) => d < fromDate && r() < 0.3);
      const targetDays = 1 + Math.floor(r() * 7);
      const ctx: PlanContextV2 = {
        weekStart: r() < 0.03 ? addDays(MON, 1) : MON, // a veces un contexto inválido: no debe generar nada
        fromDate, availableDates, awayDates, noHardDates, placeBoundSports, awayAllowedSports, prevHardDate, recentMaxMin,
      };
      const input: GeneratePlanV2Input = { targetDays, sports, focusSportId, context: ctx, existingSessions: existing, trainedDates };

      const fail = (why: string, extra: unknown = {}) => {
        throw new Error(`caso ${n} (seed ${SEED}): ${why}\n${JSON.stringify({ input, ...(extra as object) })}`);
      };
      const result = generatePlanV2(input);
      const fresh = result.sessions;
      const before = validatePlanV2(existing, ctx);

      if (ctx.weekStart !== MON) {
        if (fresh.length > 0) fail("generó sesiones con un contexto inválido", { fresh });
        continue;
      }

      // Si lo existente ya trae problemas, lo nuevo no puede agregar reglas distintas (spec §8).
      if (!isClean(before)) {
        const rules = (v: PlanValidationV2) => new Set([...v.blocks, ...v.warnings].map((c) => c.rule));
        const known = rules(before);
        const after = validatePlanV2([...existing, ...fresh], ctx);
        const added = [...rules(after)].filter((x) => !known.has(x));
        if (added.length > 0) fail("lo nuevo agregó reglas que lo existente no tenía", { added, fresh });
        uncleanChecked++;
        continue;
      }
      checked++;

      const combined = validatePlanV2([...existing, ...fresh], ctx);
      if (!isClean(combined)) fail("existentes + generadas no pasan validatePlanV2", { fresh, combined });

      const dates = fresh.map((s) => s.date);
      if (new Set(dates).size !== dates.length) fail("dos sesiones nuevas el mismo día", { fresh });
      if (dates.some((d, i) => i > 0 && d < dates[i - 1]!)) fail("sesiones no ordenadas por fecha", { fresh });
      const existingDates = new Set(existing.map((s) => s.date));
      for (const s of fresh) {
        if (s.date < fromDate) fail("sesión antes de fromDate", { s });
        if (!availableDates.includes(s.date)) fail("sesión en día no disponible", { s });
        if (existingDates.has(s.date)) fail("sesión en día con sesión existente", { s });
        if (s.status !== "pending") fail("sesión nueva no pendiente", { s });
        if (!sports.some((x) => x.sportId === s.sportId)) fail("deporte fuera de la lista", { s });
        if (!Number.isInteger(s.durationMin) || s.durationMin < 1 || s.durationMin > 180) fail("duración fuera de rango", { s });
      }

      // Cubiertos: hechas, pendientes desde fromDate (las pendientes pasadas se faltaron) y días con registro.
      const covered = new Set([
        ...existing.filter((s) => s.status === "done" || (s.status === "pending" && s.date >= fromDate)).map((s) => s.date),
        ...trainedDates,
      ]).size;
      if (fresh.length > Math.max(0, targetDays - covered)) fail("más sesiones de las necesarias", { fresh, covered });
      if (result.shortBy !== Math.max(0, targetDays - covered - fresh.length)) fail("shortBy no cuadra", { result, covered });

      // Exigentes: lo ya ocurrido puede pasarse del cupo (es contexto), pero el motor solo agrega exigentes
      // si el total de la semana queda en floor(n/3) o menos.
      const counting = [...existing, ...fresh].filter((s) => s.status === "done" || (s.status === "pending" && s.date >= fromDate));
      const hardTotal = counting.filter((s) => s.intensity === "hard").length;
      if (fresh.some((s) => s.intensity === "hard") && hardTotal > Math.floor(counting.length / 3)) fail("demasiadas exigentes", { fresh });

      // Foco: sin días fuera de casa que obliguen a reasignar, recibe k − floor(k/3) sesiones; con 2 sesiones,
      // 1 y 1 (variedad, ADR 0021). La zona solo reordena: no cambia cuántas recibe cada deporte.
      const focusOk = sports.some((s) => s.sportId === focusSportId) && new Set(sports.map((s) => s.sportId)).size > 1;
      if (focusOk && awayDates.length === 0) {
        const k = fresh.length;
        const got = fresh.filter((s) => s.sportId === focusSportId).length;
        if (got !== (k === 2 ? 1 : k - Math.floor(k / 3))) fail("reparto del foco", { got, k, fresh });
      }
    }

    // Que la propiedad no pase "en vacío": la mayoría de los casos deben revisarse de verdad.
    expect(checked).toBeGreaterThan(RUNS / 4);
    expect(uncleanChecked).toBeGreaterThan(0);
  });
});

describe("generatePlanV2 — sesión larga y recuperación", () => {
  it("la sesión larga nunca cae el día después de una exigente", () => {
    // Foco natación, días mié y jue disponibles, exigente existente el martes:
    // el miércoles es de recuperación, así que la larga va el jueves (base).
    const r = generatePlanV2({
      targetDays: 3,
      sports: [{ sportId: "swimming", typicalDurationMin: 40 }],
      focusSportId: "swimming",
      context: {
        weekStart: "2026-12-07",
        fromDate: "2026-12-09",
        availableDates: ["2026-12-09", "2026-12-10"],
        recentMaxMin: { swimming: 50 },
      },
      existingSessions: [{ date: "2026-12-08", sportId: "swimming", durationMin: 40, intensity: "hard", status: "done" }],
    });
    const wed = r.sessions.find((s) => s.date === "2026-12-09");
    const thu = r.sessions.find((s) => s.date === "2026-12-10");
    expect(wed?.purpose).toBe("recovery");
    expect(wed?.durationMin).toBe(40);
    expect(thu?.purpose).toBe("long");
    expect(thu?.durationMin).toBe(50); // típica 40 × 1,25, bajo el tope de 55
  });

  it("si la única sesión del foco es de recuperación, no hay sesión larga", () => {
    const r = generatePlanV2({
      targetDays: 2,
      sports: [{ sportId: "swimming", typicalDurationMin: 40 }],
      focusSportId: "swimming",
      context: {
        weekStart: "2026-12-07",
        fromDate: "2026-12-09",
        availableDates: ["2026-12-09"],
        recentMaxMin: { swimming: 50 },
      },
      existingSessions: [{ date: "2026-12-08", sportId: "swimming", durationMin: 40, intensity: "hard", status: "done" }],
    });
    expect(r.sessions).toHaveLength(1);
    expect(r.sessions[0]).toMatchObject({ purpose: "recovery", intensity: "easy", durationMin: 40 });
  });
});

describe("revisión v2-2", () => {
  const ctx: PlanContextV2 = { weekStart: "2026-12-07", fromDate: "2026-12-07", availableDates: ["2026-12-07", "2026-12-09", "2026-12-11"] };
  const swim = [{ sportId: "swimming", typicalDurationMin: 45 }];

  it("con un contexto inválido el generador no produce nada", () => {
    expect(generatePlanV2({ targetDays: 2, sports: swim, context: { ...ctx, weekStart: "2026-12-08" } })).toEqual({ sessions: [], shortBy: 0 });
    expect(generatePlanV2({ targetDays: 2, sports: swim, context: { ...ctx, fromDate: "hoy" } })).toEqual({ sessions: [], shortBy: 0 });
  });

  it.each(["constructor", "toString", "__proto__"])("la intensidad '%s' es un bloqueo (claves heredadas)", (bad) => {
    const r = validatePlanV2([{ date: "2026-12-07", sportId: "swimming", durationMin: 45, intensity: bad as never, status: "pending" }], ctx);
    expect(r.blocks.map((b) => b.rule)).toContain("invalid_session");
  });

  it("un máximo reciente menor a 1 minuto se trata como sin historial", () => {
    const r = generatePlanV2({ targetDays: 2, sports: swim, context: { ...ctx, recentMaxMin: { swimming: 0.5 } } });
    expect(r.sessions.every((s) => s.durationMin === 45)).toBe(true);
    expect(validatePlanV2(r.sessions, { ...ctx, recentMaxMin: { swimming: 0.5 } }).ok).toBe(true);
  });

  it("prevHardDate solo cuenta si es el domingo anterior (igual en generador y validador)", () => {
    const wednesday = { ...ctx, availableDates: ["2026-12-10"], prevHardDate: "2026-12-09" };
    const r = generatePlanV2({ targetDays: 1, sports: swim, context: wednesday });
    expect(r.sessions[0]?.purpose).not.toBe("recovery");
  });

  it("deportes repetidos: se queda la primera aparición", () => {
    const r = generatePlanV2({
      targetDays: 2,
      sports: [{ sportId: "swimming", typicalDurationMin: 45 }, { sportId: "swimming", typicalDurationMin: 90 }],
      context: ctx,
    });
    expect(r.sessions.map((s) => s.durationMin)).toEqual([45, 45]);
  });

  it("una duración típica de 0,6 se redondea a 1 en vez de descartar el deporte", () => {
    const r = generatePlanV2({ targetDays: 1, sports: [{ sportId: "swimming", typicalDurationMin: 0.6 }], context: ctx });
    expect(r.sessions.map((s) => s.durationMin)).toEqual([1]);
  });

  it("los mensajes usan el día de la semana, no la fecha ISO", () => {
    const r = validatePlanV2([{ date: "2026-12-08", sportId: "swimming", durationMin: 45, intensity: "moderate", status: "pending" }], ctx);
    expect(r.warnings[0]?.message).toMatch(/^El martes 8 /);
  });

  it("el aviso de aumento brusco dice de dónde viene la evidencia", () => {
    const r = validatePlanV2(
      [{ date: "2026-12-07", sportId: "swimming", durationMin: 80, intensity: "moderate", status: "pending" }],
      { ...ctx, recentMaxMin: { swimming: 50 } },
    );
    expect(r.warnings.find((w) => w.rule === "session_spike")?.message).toMatch(/corredores/);
  });
});

describe("validatePlanV2 · edición (ADR 0018)", () => {
  // "Hoy" es el miércoles 9: lunes y martes ya pasaron.
  const TODAY = D(2);
  const c = context({ fromDate: TODAY });
  const hard = (date: string, extra: Partial<PlannedSession> = {}) => session(date, "swimming", 45, { intensity: "hard", ...extra });
  const mine = { editedByUser: true } as const;
  const find = (r: PlanValidationV2, rule: string) => r.warnings.find((w) => w.rule === rule);

  describe("avisos (notices)", () => {
    it("una semana vacía devuelve notices vacío", () => {
      expect(validatePlanV2([], c).notices).toEqual([]);
    });

    it("un contexto inválido también devuelve notices (vacío)", () => {
      expect(validatePlanV2([], context({ weekStart: D(1) })).notices).toEqual([]);
    });

    it("una exigente tuya del martes + una del motor el viernes (4 activas): ok, sin advertencias y con 1 aviso", () => {
      const plan = [
        session(D(0), "swimming", 45, { status: "done" }),
        hard(D(1), { status: "done", ...mine }),
        hard(D(4)),
        session(D(6)),
      ];
      const r = validatePlanV2(plan, c);
      expect(r.ok).toBe(true);
      expect(r.blocks).toEqual([]);
      expect(r.warnings).toEqual([]);
      expect(r.notices).toHaveLength(1);
      expect(r.notices[0]).toMatchObject({ rule: "extra_hard", level: "info" });
    });

    it("el aviso dice cuántas exigentes hay en total y cuál es el máximo recomendado", () => {
      const plan = [
        session(D(0), "swimming", 45, { status: "done" }),
        hard(D(1), { status: "done", ...mine }),
        hard(D(4)),
        session(D(6)),
      ];
      const msg = validatePlanV2(plan, c).notices[0]?.message ?? "";
      expect(msg).toMatch(/\b2\b/); // exigentes en total
      expect(msg).toMatch(/\b1\b/); // máximo recomendado: floor(4 / 3)
    });

    it("con exigentes tuyas futuras sobre 1 de cada 3 tampoco hay advertencia, solo aviso", () => {
      const r = validatePlanV2([hard(D(2), mine), session(D(3)), hard(D(5), mine)], c);
      expect(r.ok).toBe(true);
      expect(warnRules(r)).not.toContain("too_many_hard");
      expect(r.notices).toEqual([expect.objectContaining({ rule: "extra_hard", level: "info" })]);
    });

    it("solo exigentes tuyas (todas exigentes, ninguna seguida): ok con aviso", () => {
      const r = validatePlanV2([hard(D(2), mine), hard(D(4), mine), hard(D(6), mine)], c);
      expect(r.ok).toBe(true);
      expect(r.warnings).toEqual([]);
      expect(r.notices.map((n) => n.rule)).toEqual(["extra_hard"]);
    });

    it("sin exigentes tuyas no hay aviso, aunque haya demasiadas exigentes del motor", () => {
      const twoOfThree = [hard(D(2)), hard(D(4)), session(D(6))];
      const r = validatePlanV2(twoOfThree, c);
      expect(warnRules(r)).toContain("too_many_hard");
      expect(r.notices).toEqual([]);
    });

    it("con exigentes tuyas dentro del máximo no hay aviso", () => {
      const r = validatePlanV2([hard(D(2), mine), session(D(4)), session(D(6))], c);
      expect(r.notices).toEqual([]);
      expect(isClean(r)).toBe(true);
    });

    it("si las exigentes del motor ya disparan too_many_hard, no se repite con un aviso", () => {
      const plan = [session(D(0), "swimming", 45, { status: "done" }), hard(D(2)), hard(D(4)), hard(D(6), mine)];
      const r = validatePlanV2(plan, c);
      expect(warnRules(r)).toContain("too_many_hard");
      expect(r.notices).toEqual([]);
    });

    it("el aviso indica tus exigentes en sessionIndexes", () => {
      const r = validatePlanV2([hard(D(2), mine), session(D(3)), hard(D(5), mine)], c);
      expect(r.notices[0]?.sessionIndexes).toEqual([0, 2]);
    });

    it("el aviso usa singular y no dice 'como máximo 0'", () => {
      const r = validatePlanV2([hard(D(3), mine), session(D(5))], c);
      const msg = r.notices[0]?.message ?? "";
      expect(msg).toMatch(/1 sesión exigente/);
      expect(msg).not.toMatch(/como máximo 0/);
    });

    it("ok no depende de los avisos", () => {
      const r = validatePlanV2([hard(D(2), mine), session(D(3)), hard(D(5), mine)], c);
      expect(r.notices.length).toBeGreaterThan(0);
      expect(r.ok).toBe(r.blocks.length === 0 && r.warnings.length === 0);
      expect(r.ok).toBe(true);
    });
  });

  describe("too_many_hard cuenta solo las exigentes del motor", () => {
    it("advierte si las exigentes sin editar superan floor(activas / 3), aunque también haya tuyas", () => {
      const plan = [session(D(0), "swimming", 45, { status: "done" }), hard(D(2)), hard(D(4)), hard(D(6), mine)];
      const w = find(validatePlanV2(plan, c), "too_many_hard");
      expect(w).toBeDefined();
      expect(w?.level).toBe("warn");
    });

    it("sessionIndexes de too_many_hard incluye solo las exigentes futuras sin editar", () => {
      const plan = [session(D(0), "swimming", 45, { status: "done" }), hard(D(2)), hard(D(4)), hard(D(6), mine)];
      expect(find(validatePlanV2(plan, c), "too_many_hard")?.sessionIndexes).toEqual([1, 2]);
    });

    it("el pasado sigue siendo contexto: exigentes hechas de más + una futura del motor → sessionIndexes solo la futura", () => {
      const plan = [
        hard(D(0), { status: "done" }),
        hard(D(1), { status: "done" }),
        session(D(2)),
        hard(D(4)),
        session(D(6)),
      ];
      const w = find(validatePlanV2(plan, c), "too_many_hard");
      expect(w?.sessionIndexes).toEqual([3]);
    });
  });

  describe("advertencias globales con sessionIndexes", () => {
    it("hard_back_to_back indica las exigentes futuras pegadas (índices del arreglo de entrada)", () => {
      const plan = [
        session(D(0), "swimming", 45, { status: "skipped" }), // no activa: igual ocupa el índice 0
        hard(D(3)),
        hard(D(4)),
        session(D(6)),
      ];
      const w = find(validatePlanV2(plan, c), "hard_back_to_back");
      expect(w).toMatchObject({ level: "warn" });
      expect(w?.sessionIndexes).toEqual([1, 2]);
    });

    it("hard_back_to_back no incluye la exigente pasada, solo la futura que queda pegada a ella", () => {
      const plan = [hard(D(1), { status: "done" }), hard(D(2)), session(D(4)), session(D(6))];
      expect(find(validatePlanV2(plan, c), "hard_back_to_back")?.sessionIndexes).toEqual([1]);
    });

    it("hard_back_to_back no incluye una exigente futura que no está pegada a otra", () => {
      const plan = [hard(D(2)), hard(D(3)), session(D(4)), hard(D(6))];
      expect(find(validatePlanV2(plan, c), "hard_back_to_back")?.sessionIndexes).toEqual([0, 1]);
    });

    it("hard_back_to_back con la exigente del domingo anterior indica la exigente del lunes", () => {
      const ctx = context({ prevHardDate: PREV_SUN });
      const plan = [session(D(2)), hard(D(0)), session(D(4))];
      expect(find(validatePlanV2(plan, ctx), "hard_back_to_back")?.sessionIndexes).toEqual([1]);
    });

    it("dos exigentes tuyas en días seguidos siguen siendo advertencia (con ambas sesiones)", () => {
      const r = validatePlanV2([hard(D(3), mine), hard(D(4), mine), session(D(6))], c);
      expect(r.ok).toBe(false);
      expect(find(r, "hard_back_to_back")?.sessionIndexes).toEqual([0, 1]);
    });

    it("not_enough_rest_days indica las sesiones futuras en días sin nada hecho ni pasado", () => {
      const plan = [
        session(D(0), "swimming", 20, { status: "done" }),
        session(D(1), "swimming", 20, { status: "done" }),
        session(D(2), "swimming", 20, { status: "done" }),
        session(D(2), "tennis", 20), // hoy ya hay una hecha: no es la que quita el descanso
        session(D(3), "swimming", 20),
        session(D(4), "swimming", 20),
        session(D(5), "swimming", 20),
        session(D(6), "swimming", 20),
      ];
      const w = find(validatePlanV2(plan, c), "not_enough_rest_days");
      expect(w).toMatchObject({ level: "warn" });
      expect(w?.sessionIndexes).toEqual([4, 5, 6, 7]);
    });

    it("las advertencias por sesión siguen usando sessionIndex", () => {
      const r = validatePlanV2([session(D(3))], context({ fromDate: TODAY, availableDates: [D(4)] }));
      expect(find(r, "date_not_available")).toMatchObject({ sessionIndex: 0 });
    });
  });

  describe("lo pasado editado es un hecho: no advierte", () => {
    it("una sesión hecha y editada muy sobre el máximo reciente no genera session_spike", () => {
      const ctx = context({ fromDate: TODAY, recentMaxMin: { swimming: 40 } });
      const r = validatePlanV2([session(D(1), "swimming", 150, { status: "done", ...mine })], ctx);
      expect(warnRules(r)).not.toContain("session_spike");
      expect(isClean(r)).toBe(true);
    });

    it("una sesión pasada editada en un día no disponible no genera date_not_available", () => {
      const ctx = context({ fromDate: TODAY, availableDates: [D(4)] });
      const r = validatePlanV2([session(D(0), "tennis", 60, { status: "done", ...mine })], ctx);
      expect(isClean(r)).toBe(true);
    });

    it("una exigente pasada editada en un día cargado no genera no_hard_day", () => {
      const ctx = context({ fromDate: TODAY, noHardDates: [D(1)] });
      const r = validatePlanV2([hard(D(1), { status: "done", ...mine })], ctx);
      expect(warnRules(r)).not.toContain("no_hard_day");
    });

    it("dos exigentes pasadas editadas en días seguidos no generan hard_back_to_back", () => {
      const r = validatePlanV2([hard(D(0), { status: "done", ...mine }), hard(D(1), { status: "done", ...mine }), session(D(4))], c);
      expect(warnRules(r)).not.toContain("hard_back_to_back");
      expect(r.ok).toBe(true);
    });
  });
});

describe("duraciones en múltiplos de 5 (ADR 0026)", () => {
  /** Una sola sesión de trote (tope +10% sin mínimo de 5 min, ADR 0037), sin foco. */
  const one = (typicalDurationMin: number, recentMax?: number) => {
    const { sessions } = gen({
      targetDays: 1,
      sports: [{ sportId: "running", typicalDurationMin }],
      context: { availableDates: [D(0)], recentMaxMin: recentMax === undefined ? {} : { running: recentMax } },
    });
    expect(sessions).toHaveLength(1);
    return sessions[0]!;
  };
  /** Semana con foco en un deporte, trote si no se dice (lunes, jueves y domingo): el domingo puede ser la larga. */
  const focusWeek = (typicalDurationMin: number, recentMax?: number, sportId = "running") =>
    gen({
      targetDays: 3,
      sports: [{ sportId, typicalDurationMin }],
      focusSportId: sportId,
      context: { recentMaxMin: recentMax === undefined ? {} : { [sportId]: recentMax } },
    }).sessions;
  const longOf = (xs: PlannedSession[]) => xs.filter((s) => s.purpose === "long");
  const reason = (s: PlannedSession, code: string) => s.reasons!.find((x) => x.code === code);

  it("PLAN_V2.ROUND_TO_MIN es 5", () => {
    expect(PLAN_V2).toMatchObject({ ROUND_TO_MIN: 5 });
  });

  describe("spikeCap no cambia", () => {
    it.each([[35, 38], [37, 40], [40, 44], [45, 49], [46, 50], [30, 33], [9, 9], [3, 3]])("máximo %d → tope %d, sin redondear a 5", (max, cap) => {
      expect(spikeCap(max)).toBe(cap);
    });

    it.each([undefined, 0, 0.5, Number.NaN])("sin historial válido (%s) → Infinity", (max) => {
      expect(spikeCap(max)).toBe(Number.POSITIVE_INFINITY);
    });

    it("el validador sigue aceptando hasta el tope sin redondear (44 con máximo 40) y advierte desde 45", () => {
      const c = context({ recentMaxMin: { running: 40 } });
      expect(isClean(validatePlanV2([session(D(0), "running", 44)], c))).toBe(true);
      const r = validatePlanV2([session(D(0), "running", 45)], c);
      expect(warnRules(r)).toEqual(["session_spike"]);
      expect(r.warnings[0]!.message).toContain("tope: 44 min");
    });
  });

  describe("roundedSpikeCap", () => {
    it.each([[35, 35], [40, 40], [37, 40], [46, 50], [50, 55], [30, 30], [41, 45], [10, 10], [9, 9], [6, 6], [37.5, 40]])("máximo %d → %d", (max, expected) => {
      expect(roundedSpikeCap(max)).toBe(expected);
    });

    it.each([[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]])("con un tope menor a 10 no se redondea: máximo %d → %d", (max, expected) => {
      expect(roundedSpikeCap(max)).toBe(expected);
    });

    it.each([undefined, 0, 0.5, Number.NaN, Number.POSITIVE_INFINITY])("sin historial válido (%s) → Infinity", (max) => {
      expect(roundedSpikeCap(max)).toBe(Number.POSITIVE_INFINITY);
    });

    it("para máximos de 1 a 300 es el mayor múltiplo de 5 bajo el tope", () => {
      for (let max = 1; max <= 300; max++) {
        const cap = spikeCap(max);
        const rounded = roundedSpikeCap(max);
        if (cap < 10) {
          expect(rounded, `máximo ${max}`).toBe(cap);
          continue;
        }
        expect(rounded % 5, `máximo ${max}`).toBe(0);
        expect(rounded, `máximo ${max}`).toBeLessThanOrEqual(cap);
        expect(rounded + 5, `máximo ${max}`).toBeGreaterThan(cap);
      }
    });
  });

  describe("duración de cada sesión", () => {
    it("si la típica supera el tope, baja al múltiplo de 5: típica 60 y máximo 35 → 35", () => {
      expect(one(60, 35).durationMin).toBe(35);
    });

    it("una típica bajo el tope se respeta aunque no sea múltiplo de 5: típica 42 y máximo 40 → 42", () => {
      expect(one(42, 40).durationMin).toBe(42);
    });

    it("una típica igual al tope se respeta: típica 44 y máximo 40 → 44", () => {
      expect(one(44, 40).durationMin).toBe(44);
    });

    it("una típica 1 minuto sobre el tope ya se redondea: típica 45 y máximo 40 → 40", () => {
      expect(one(45, 40).durationMin).toBe(40);
    });

    it.each([60, 42])("sin historial, la típica %d queda tal cual", (typical) => {
      expect(one(typical).durationMin).toBe(typical);
    });

    it("con un tope menor a 5 usa el tope, nunca 0: típica 60 y máximo 3 → 3", () => {
      expect(one(60, 3).durationMin).toBe(3);
    });
  });

  describe("razón capped", () => {
    it("lleva la duración ya redondeada", () => {
      expect(reason(one(60, 35), "capped")).toEqual({ code: "capped", recentMaxMin: 35, durationMin: 35 });
    });

    it("no aparece si la típica se respetó, aunque supere el tope redondeado", () => {
      expect(reason(one(42, 40), "capped")).toBeUndefined();
      expect(reason(one(44, 40), "capped")).toBeUndefined();
    });

    it("no aparece sin historial", () => {
      expect(reason(one(60), "capped")).toBeUndefined();
    });
  });

  describe("sesión larga del foco", () => {
    it.each([
      [45, 100, 55], // 56,25 → 55
      [40, 100, 50],
      [42, 100, 50], // 52,5 → 50
      [60, 62, 65], // manda el tope: 68 → 65
      [42, 42, 45], // tope 46 → 45
      [170, 200, 180], // tope diario
    ])("típica %d y máximo %d → larga de %d", (typical, max, expected) => {
      const sessions = focusWeek(typical, max);
      const long = longOf(sessions);
      expect(long.map((s) => s.durationMin)).toEqual([expected]);
      expect(reason(long[0]!, "long")).toEqual({ code: "long", typicalMin: typical, durationMin: expected });
      for (const s of sessions) if (s.purpose !== "long") expect(s.durationMin).toBe(typical);
    });

    it.each([
      [45, 45], // tope 49 → 45, no supera la típica
      [42, 40], // tope 44 → 40
      [10, 100], // 12,5 → 10
      [3, 100], // 3,75 → 0
      [180, 200], // ya está en el tope diario
    ])("típica %d y máximo %d → no hay larga y se mantiene la típica", (typical, max) => {
      const sessions = focusWeek(typical, max);
      expect(sessions).toHaveLength(3);
      expect(longOf(sessions)).toEqual([]);
      for (const s of sessions) {
        expect(s.durationMin).toBe(typical);
        expect(reason(s, "long")).toBeUndefined();
      }
    });

    // El redondeo no puede dejar sin salida a quien ya hace su típica: se le dice hasta dónde puede llegar.
    it.each([[45, 45, 49], [40, 40, 44], [42, 40, 44], [35, 35, 38]])(
      "típica %d y máximo %d → sin larga, pero una sola sesión del foco dice que puedes llegar a %d",
      (typical, max, maxMin) => {
        const found = focusWeek(typical, max).flatMap((s) => (reason(s, "stretch") ? [reason(s, "stretch")] : []));
        expect(found).toEqual([{ code: "stretch", recentMaxMin: max, maxMin }]);
      },
    );

    it.each([[45, 100], [60, 35], [10, 100], [180, 200], [45, 46]])("típica %d y máximo %d → no hace falta esa razón", (typical, max) => {
      expect(focusWeek(typical, max).some((s) => reason(s, "stretch"))).toBe(false);
    });

    it("hacer esa sesión estirada destraba la progresión de minutos y la larga", () => {
      const raised = spikeCap(45); // 49
      expect(spikeCap(raised)).toBeGreaterThanOrEqual(50);
      expect(longOf(focusWeek(45, raised)).map((s) => s.durationMin)).toEqual([50]);
    });

    it("sin historial no hay larga", () => {
      expect(longOf(focusWeek(45))).toEqual([]);
    });
  });

  it.each(["running", "swimming"])("propiedad (%s): con máximos 1..300 y típicas 10..240 la duración nunca pasa el tope y es la típica o un múltiplo de 5", (sportId) => {
    const failures: string[] = [];
    for (let max = 1; max <= 300; max++) {
      const cap = spikeCap(max, sportId);
      for (let typical = 10; typical <= 240; typical++) {
        const { sessions } = generatePlanV2({
          targetDays: 1,
          sports: [{ sportId, typicalDurationMin: typical }],
          context: { weekStart: MON, fromDate: MON, availableDates: [MON], recentMaxMin: { [sportId]: max } },
        });
        const s = sessions[0];
        const base = Math.min(typical, 180); // la típica ya recortada al tope diario
        const d = s?.durationMin ?? Number.NaN;
        const ok =
          sessions.length === 1 && d >= 1 && d <= cap &&
          (base <= cap ? d === base : cap < 10 ? d === cap : d % 5 === 0 && d + 5 > cap) &&
          s!.reasons!.some((x) => x.code === "capped") === d < base;
        if (!ok) failures.push(`máximo ${max}, típica ${typical} → ${d}`);
      }
    }
    expect(failures.length, failures.slice(0, 5).join(" | ")).toBe(0);
  }, 30_000);

  it.each(["running", "swimming"])("propiedad (%s): la larga es múltiplo de 5, supera la típica y respeta tope, 180 min y +25%; el plan pasa limpio", (sportId) => {
    const failures: string[] = [];
    let longs = 0;
    for (let max = 1; max <= 300; max += 3) {
      for (let typical = 10; typical <= 240; typical += 7) {
        const sessions = focusWeek(typical, max, sportId);
        const base = Math.min(typical, 180);
        const limit = Math.min(spikeCap(max, sportId), 180, base * 1.25);
        const expected = Math.floor(limit / 5) * 5;
        const got = longOf(sessions).map((s) => s.durationMin);
        const want = expected > base ? [expected] : [];
        longs += want.length;
        const clean = isClean(validatePlanV2(sessions, context({ recentMaxMin: { [sportId]: max } })));
        if (sessions.length !== 3 || !clean || JSON.stringify(got) !== JSON.stringify(want)) {
          failures.push(`máximo ${max}, típica ${typical} → [${got}], se esperaba [${want}]`);
        }
      }
    }
    expect(longs).toBeGreaterThan(0);
    expect(failures.length, failures.slice(0, 5).join(" | ")).toBe(0);
  }, 30_000);
});
