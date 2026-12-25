import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import { applyPlanEdit } from "./edit";
import type { PlanEdit } from "./edit";
import { generatePlanV2 } from "./planner";
import type { GeneratePlanV2Input, PlanContextV2 } from "./planner";
import type { PlannedSession, PlanReason } from "./types";

// Razones del plan (ADR 0021, paso P2): explican lo que el motor YA hace, sin criterios nuevos.
// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const WEEK = datesOfWeek(MON);

const context = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({
  weekStart: MON,
  fromDate: MON,
  availableDates: WEEK,
  ...extra,
});

const SPORTS = [
  { sportId: "swimming", typicalDurationMin: 45 },
  { sportId: "tennis", typicalDurationMin: 60 },
];
const SWIM_ONLY = [{ sportId: "swimming", typicalDurationMin: 60 }];

type GenOverrides = Partial<Omit<GeneratePlanV2Input, "context">> & { context?: Partial<PlanContextV2> };
const gen = (o: GenOverrides = {}) =>
  generatePlanV2({ targetDays: 3, sports: SPORTS, ...o, context: context(o.context) });

const reasonsOf = (s: PlannedSession): PlanReason[] => {
  const r = (s as PlannedSession & { reasons?: PlanReason[] }).reasons;
  expect(r, `la sesión del ${s.date} no trae razones`).toBeDefined();
  return r!;
};
const byDate = (xs: PlannedSession[], date: string) => {
  const s = xs.find((x) => x.date === date);
  expect(s, `no hay sesión el ${date}`).toBeDefined();
  return s!;
};
const SPORT_CODES = ["focus", "rotation", "only_sport", "place"];
const INTENSITY_CODES = ["hard", "recovery", "moderate"];
const DURATION_CODES = ["long", "capped"];

/** Estructura común a toda razón: spread, 1 de deporte, 1 de intensidad y 0 o 1 de duración, en ese orden. */
function expectShape(s: PlannedSession) {
  const r = reasonsOf(s);
  expect(["spread", "available"]).toContain(r[0]!.code);
  expect(r.length === 3 || r.length === 4, `la sesión del ${s.date} tiene ${r.length} razones`).toBe(true);
  expect(SPORT_CODES).toContain(r[1]!.code);
  expect(INTENSITY_CODES).toContain(r[2]!.code);
  if (r.length === 4) expect(DURATION_CODES).toContain(r[3]!.code);
  // La razón de deporte nombra el deporte final de la sesión.
  expect((r[1] as { sportId?: string }).sportId).toBe(s.sportId);
}

/** Las razones no pueden contradecir los campos de la sesión. */
function expectConsistent(s: PlannedSession) {
  const codes = reasonsOf(s).map((x) => x.code);
  expect(codes.includes("hard"), `hard ⇔ intensidad exigente (${s.date})`).toBe(s.intensity === "hard");
  expect(codes.includes("hard"), `hard ⇔ purpose quality (${s.date})`).toBe(s.purpose === "quality");
  expect(codes.includes("recovery"), `recovery ⇔ purpose recovery (${s.date})`).toBe(s.purpose === "recovery");
  expect(codes.includes("recovery") ? s.intensity : "easy").toBe("easy");
  expect(codes.includes("long"), `long ⇔ purpose long (${s.date})`).toBe(s.purpose === "long");
  for (const r of reasonsOf(s)) {
    if (r.code === "long" || r.code === "capped") expect(r.durationMin).toBe(s.durationMin);
  }
}

describe("generatePlanV2 — razones (ADR 0021 P2)", () => {
  describe("forma general", () => {
    const scenarios: [string, GenOverrides][] = [
      ["con foco", { focusSportId: "swimming" }],
      ["sin foco", {}],
      ["un solo deporte", { sports: SWIM_ONLY }],
      ["con historial reciente", { focusSportId: "swimming", targetDays: 5, context: { recentMaxMin: { swimming: 100, tennis: 30 } } }],
      ["con días fuera de casa", { focusSportId: "swimming", context: { awayDates: [D(3)], placeBoundSports: ["swimming"] } }],
    ];

    it.each(scenarios)("toda sesión trae razones que parten con spread y siguen el orden (%s)", (_name, o) => {
      const { sessions } = gen(o);
      expect(sessions.length).toBeGreaterThan(0);
      for (const s of sessions) expectShape(s);
    });

    it.each(scenarios)("las razones son coherentes con intensidad, purpose y duración (%s)", (_name, o) => {
      const { sessions } = gen(o);
      for (const s of sessions) expectConsistent(s);
    });

    it("sin sesiones nuevas no hay nada que explicar", () => {
      expect(gen({ targetDays: 0 }).sessions).toEqual([]);
    });
  });

  describe("foco con 3 sesiones", () => {
    // Disponible lunes, martes y jueves → días L, M, J. Mezcla por defecto: foco, foco, otro (natación lunes y
    // martes = tren superior dos días seguidos). La zona (ADR 0021) la cambia a natación, tenis, natación.
    // Exigente el lunes (foco); el martes es recuperación.
    const { sessions } = gen({ focusSportId: "swimming", context: { availableDates: [D(0), D(1), D(3)] } });

    it("explica la exigente del foco con el orden y forma exactos", () => {
      const mon = byDate(sessions, D(0));
      expect(mon).toMatchObject({ sportId: "swimming", intensity: "hard" });
      expect(reasonsOf(mon)).toEqual([{ code: "available" }, { code: "focus", sportId: "swimming" }, { code: "hard" }]);
    });

    it("explica la sesión de recuperación tras la exigente", () => {
      const tue = byDate(sessions, D(1));
      expect(tue).toMatchObject({ sportId: "tennis", intensity: "easy", purpose: "recovery" });
      expect(reasonsOf(tue)).toEqual([{ code: "available" }, { code: "rotation", sportId: "tennis" }, { code: "zone" }, { code: "recovery" }]);
    });

    it("el jueves vuelve el foco: la zona movió la natación para no repetir tren superior", () => {
      const thu = byDate(sessions, D(3));
      expect(thu.sportId).toBe("swimming");
      expect(reasonsOf(thu)).toEqual([{ code: "spread" }, { code: "focus", sportId: "swimming" }, { code: "zone" }, { code: "moderate" }]);
    });

    it("2 sesiones con razón focus y 1 con rotation", () => {
      const codes = sessions.map((s) => reasonsOf(s)[1]!.code);
      expect(codes.filter((c) => c === "focus")).toHaveLength(2);
      expect(codes.filter((c) => c === "rotation")).toHaveLength(1);
    });
  });

  describe("sin foco y con 2 deportes", () => {
    it("todas las sesiones tienen razón rotation, cada una con su deporte", () => {
      const { sessions } = gen({ focusSportId: null });
      expect(sessions.map((s) => s.sportId)).toEqual(["swimming", "tennis", "swimming"]);
      expect(sessions.map((s) => reasonsOf(s)[1])).toEqual([
        { code: "rotation", sportId: "swimming" },
        { code: "rotation", sportId: "tennis" },
        { code: "rotation", sportId: "swimming" },
      ]);
    });

    it("un foco que no está entre tus deportes se trata como sin foco: rotation", () => {
      const { sessions } = gen({ focusSportId: "football" });
      for (const s of sessions) expect(reasonsOf(s)[1]!.code).toBe("rotation");
    });

    it("explica la semana completa (lunes exigente, jueves y domingo moderados)", () => {
      const { sessions } = gen();
      expect(sessions.map(reasonsOf)).toEqual([
        [{ code: "spread" }, { code: "rotation", sportId: "swimming" }, { code: "hard" }],
        [{ code: "spread" }, { code: "rotation", sportId: "tennis" }, { code: "moderate" }],
        [{ code: "spread" }, { code: "rotation", sportId: "swimming" }, { code: "moderate" }],
      ]);
    });
  });

  describe("un solo deporte", () => {
    it("sin foco, la razón es only_sport", () => {
      const { sessions } = gen({ sports: SWIM_ONLY, targetDays: 2 });
      expect(sessions).toHaveLength(2);
      for (const s of sessions) expect(reasonsOf(s)[1]).toEqual({ code: "only_sport", sportId: "swimming" });
    });

    it("aunque sea tu foco, la razón es only_sport (no focus)", () => {
      const { sessions } = gen({ sports: SWIM_ONLY, focusSportId: "swimming", targetDays: 2 });
      for (const s of sessions) expect(reasonsOf(s)[1]).toEqual({ code: "only_sport", sportId: "swimming" });
    });

    it("los deportes inválidos o repetidos no cuentan: sigue siendo only_sport", () => {
      const sports = [
        { sportId: "swimming", typicalDurationMin: 60 },
        { sportId: "swimming", typicalDurationMin: 30 },
        { sportId: "tennis", typicalDurationMin: 0 },
        { sportId: "", typicalDurationMin: 45 },
      ];
      const { sessions } = gen({ sports, targetDays: 2 });
      expect(sessions.length).toBeGreaterThan(0);
      for (const s of sessions) expect(reasonsOf(s)[1]).toEqual({ code: "only_sport", sportId: "swimming" });
    });
  });

  describe("lugar (fuera de casa)", () => {
    // Días: lunes, jueves y domingo; la mezcla pide natación, natación, tenis, pero el lunes estás fuera y la
    // piscina no está disponible: el motor reacomoda (tenis el lunes, natación el domingo).
    const LUGAR = { targetDays: 3, focusSportId: "swimming" } as const;
    const DAYS3 = [D(0), D(3), D(6)];
    const { sessions } = gen({ ...LUGAR, context: { availableDates: DAYS3, awayDates: [D(0)], placeBoundSports: ["swimming"] } });

    it("la sesión que cambió de deporte por el lugar tiene razón place", () => {
      const mon = byDate(sessions, D(0));
      expect(mon.sportId).toBe("tennis");
      expect(reasonsOf(mon)[1]).toEqual({ code: "place", sportId: "tennis" });
    });

    it("la sesión que no cambió mantiene su razón de foco", () => {
      const thu = byDate(sessions, D(3));
      expect(thu.sportId).toBe("swimming");
      expect(reasonsOf(thu)[1]).toEqual({ code: "focus", sportId: "swimming" });
    });

    it("si el deporte se puede hacer fuera (awayAllowedSports), no hay razón place", () => {
      const r = gen({
        ...LUGAR,
        context: { availableDates: DAYS3, awayDates: [D(0)], placeBoundSports: ["swimming"], awayAllowedSports: { [D(0)]: ["swimming"] } },
      });
      for (const s of r.sessions) expect(reasonsOf(s)[1]!.code).not.toBe("place");
    });

    it("estar fuera con un deporte que no necesita lugar no genera razón place", () => {
      const r = gen({ ...LUGAR, context: { availableDates: DAYS3, awayDates: [D(0)], placeBoundSports: ["tennis"] } });
      for (const s of r.sessions) expect(reasonsOf(s)[1]!.code).not.toBe("place");
    });
  });

  describe("duración", () => {
    it("sesión acortada por el tope de 30 días: capped con tu máxima reciente", () => {
      // Trote típico 45, máxima reciente 30 → tope 33, redondeado a 30 (ADR 0026).
      const sports = [{ sportId: "running", typicalDurationMin: 45 }, { sportId: "tennis", typicalDurationMin: 60 }];
      const { sessions } = gen({ targetDays: 2, sports, context: { recentMaxMin: { running: 30 } } });
      const run = byDate(sessions, D(0));
      expect(run).toMatchObject({ sportId: "running", durationMin: 30 });
      expect(reasonsOf(run)).toEqual([
        { code: "spread" },
        { code: "rotation", sportId: "running" },
        { code: "moderate" },
        { code: "capped", recentMaxMin: 30, durationMin: 30 },
      ]);
    });

    it("el deporte sin tope en la misma semana no trae razón de duración", () => {
      const { sessions } = gen({ targetDays: 2, context: { recentMaxMin: { swimming: 30 } } });
      const tennis = byDate(sessions, D(6));
      expect(tennis).toMatchObject({ sportId: "tennis", durationMin: 60 });
      expect(reasonsOf(tennis)).toHaveLength(3);
    });

    it("si el tope reciente no acorta la sesión, no hay capped", () => {
      const { sessions } = gen({ targetDays: 2, context: { recentMaxMin: { swimming: 100, tennis: 100 } } });
      for (const s of sessions) expect(reasonsOf(s).map((r) => r.code)).not.toContain("capped");
    });

    it("el tope global (no el de 30 días) no se explica como capped", () => {
      // 400 min típicos se recortan al máximo por día; sin historial no hay tope de 30 días.
      const { sessions } = gen({ targetDays: 1, sports: [{ sportId: "swimming", typicalDurationMin: 400 }] });
      expect(sessions).toHaveLength(1);
      expect(reasonsOf(sessions[0]!)).toHaveLength(3);
    });

    it("con tope global y tope de 30 días, capped compara contra la típica ya recortada", () => {
      const { sessions } = gen({
        targetDays: 1,
        sports: [{ sportId: "swimming", typicalDurationMin: 400 }],
        context: { recentMaxMin: { swimming: 100 } },
      });
      expect(sessions[0]!.durationMin).toBe(110);
      expect(reasonsOf(sessions[0]!)[3]).toEqual({ code: "capped", recentMaxMin: 100, durationMin: 110 });
    });

    it("sesión larga del foco: long con tu duración típica y la nueva duración", () => {
      // Un solo deporte, foco, típica 60, máxima reciente 100 → larga = min(110, 180, 75) = 75.
      // Días: lunes (exigente), jueves, domingo; la última base del foco (domingo) es la larga.
      const { sessions } = gen({ sports: SWIM_ONLY, focusSportId: "swimming", context: { recentMaxMin: { swimming: 100 } } });
      const sun = byDate(sessions, D(6));
      expect(sun).toMatchObject({ purpose: "long", durationMin: 75, intensity: "moderate" });
      expect(reasonsOf(sun)).toEqual([
        { code: "spread" },
        { code: "only_sport", sportId: "swimming" },
        { code: "moderate" },
        { code: "long", typicalMin: 60, durationMin: 75 },
      ]);
    });

    it("solo una sesión de la semana trae long", () => {
      const { sessions } = gen({ sports: SWIM_ONLY, focusSportId: "swimming", context: { recentMaxMin: { swimming: 100 } } });
      const longs = sessions.filter((s) => reasonsOf(s).some((r) => r.code === "long"));
      expect(longs.map((s) => s.date)).toEqual([D(6)]);
    });

    it("typicalMin de long es la típica normalizada (redondeada) del deporte", () => {
      const { sessions } = gen({
        sports: [{ sportId: "swimming", typicalDurationMin: 59.6 }],
        focusSportId: "swimming",
        context: { recentMaxMin: { swimming: 100 } },
      });
      const long = sessions.flatMap(reasonsOf).find((r) => r.code === "long");
      expect(long).toEqual({ code: "long", typicalMin: 60, durationMin: 75 });
    });

    it("long con foco y varios deportes usa focus como razón de deporte", () => {
      const { sessions } = gen({ targetDays: 4, focusSportId: "swimming", context: { recentMaxMin: { swimming: 100 } } });
      const long = sessions.find((s) => s.purpose === "long");
      expect(long).toBeDefined();
      const r = reasonsOf(long!);
      expect(r[1]).toEqual({ code: "focus", sportId: "swimming" });
      expect(r[3]).toEqual({ code: "long", typicalMin: 45, durationMin: long!.durationMin });
    });
  });
});

describe("applyPlanEdit — una sesión editada pierde sus razones (ADR 0021 §1)", () => {
  const ctx = { weekStart: MON, today: MON };
  const plan = () => gen({ focusSportId: "swimming", context: { availableDates: [D(0), D(1), D(3)] } }).sessions;
  const ok = (r: ReturnType<typeof applyPlanEdit>) => {
    if (!r.ok) throw new Error(`se esperaba ok, llegó ${r.error}`);
    return r;
  };

  it("al cambiar la duración, la sesión editada queda sin reasons (ni purpose)", () => {
    const sessions = plan();
    const r = ok(applyPlanEdit(sessions, { kind: "update", index: 2, changes: { durationMin: 50 } }, ctx));
    const edited = r.sessions[2]!;
    expect(edited.editedByUser).toBe(true);
    expect(Object.hasOwn(edited, "reasons")).toBe(false);
    expect(Object.hasOwn(edited, "purpose")).toBe(false);
  });

  it("una sesión con razones (como viene de la DB) las pierde al editarla", () => {
    const reasons: PlanReason[] = [{ code: "spread" }, { code: "focus", sportId: "swimming" }, { code: "hard" }];
    const stored = [
      { date: D(1), sportId: "swimming", durationMin: 45, intensity: "hard", status: "pending", purpose: "quality", reasons },
    ] as PlannedSession[];
    const r = ok(applyPlanEdit(stored, { kind: "update", index: 0, changes: { intensity: "moderate" } }, ctx));
    expect(r.sessions[0]).toEqual({
      date: D(1), sportId: "swimming", durationMin: 45, intensity: "moderate", status: "pending", editedByUser: true,
    });
    // La entrada no cambia.
    expect((stored[0] as PlannedSession & { reasons?: PlanReason[] }).reasons).toEqual(reasons);
  });

  it("las sesiones del motor que no tocaste conservan sus razones", () => {
    const sessions = plan();
    const r = ok(applyPlanEdit(sessions, { kind: "update", index: 2, changes: { sportId: "swimming" } }, ctx));
    expect(reasonsOf(r.sessions[0]!)).toEqual(reasonsOf(sessions[0]!));
    expect(reasonsOf(r.sessions[1]!)).toEqual(reasonsOf(sessions[1]!));
  });

  it("cambiar solo el estado no la vuelve tuya: conserva sus razones", () => {
    const sessions = plan();
    const r = ok(applyPlanEdit(sessions, { kind: "update", index: 0, changes: { status: "done" } }, { weekStart: MON, today: D(1) }));
    expect(r.sessions[0]!.editedByUser).toBeUndefined();
    expect(reasonsOf(r.sessions[0]!)).toEqual(reasonsOf(sessions[0]!));
  });

  it("no se pueden inyectar razones al agregar o editar una sesión", () => {
    const sessions = plan();
    const junkAdd = {
      kind: "add",
      session: { date: D(5), sportId: "tennis", durationMin: 60, intensity: "moderate", reasons: [{ code: "spread" }] },
    } as unknown as PlanEdit;
    const added = ok(applyPlanEdit(sessions, junkAdd, ctx));
    expect(Object.hasOwn(added.sessions.at(-1)!, "reasons")).toBe(false);

    const junkUpdate = {
      kind: "update",
      index: 2,
      changes: { durationMin: 30, reasons: [{ code: "hard" }] },
    } as unknown as PlanEdit;
    const updated = ok(applyPlanEdit(sessions, junkUpdate, ctx));
    expect(Object.hasOwn(updated.sessions[2]!, "reasons")).toBe(false);
  });

  it("no modifica la entrada: la sesión original sigue con sus razones", () => {
    const sessions = plan();
    const before = reasonsOf(sessions[2]!);
    applyPlanEdit(sessions, { kind: "update", index: 2, changes: { durationMin: 50 } }, ctx);
    expect(reasonsOf(sessions[2]!)).toEqual(before);
  });
});

describe("razones — intercambio de deportes entre días (matchDays)", () => {
  it("solo el día con restricción lleva place; un día libre que recibe el foco dice focus", () => {
    // Lunes, jueves y domingo: la rotación prevista es natación, natación, tenis; el jueves no hay piscina.
    const sessions = gen({
      focusSportId: "swimming",
      targetDays: 3,
      context: { availableDates: [D(0), D(3), D(6)], awayDates: [D(3)], placeBoundSports: ["swimming"] },
    }).sessions;
    expect(sessions.map((s) => [s.date, s.sportId])).toEqual([[D(0), "swimming"], [D(3), "tennis"], [D(6), "swimming"]]);
    expect(reasonsOf(sessions[1]!)[1]).toEqual({ code: "place", sportId: "tennis" });
    for (const s of sessions) {
      const sport = reasonsOf(s)[1]!;
      if (s.date === D(3)) expect(sport.code).not.toBe("focus");
      if (sport.code === "place") expect(s.date).toBe(D(3));
      if (s.sportId === "swimming") expect(sport).toEqual({ code: "focus", sportId: "swimming" });
    }
  });
});

describe("razones — día separado o pegado", () => {
  it("spread solo si no hay otra sesión el día antes ni el día después (incluidas las que ya existían)", () => {
    const sessions = gen({
      targetDays: 3,
      context: { availableDates: [D(2), D(5)] },
      existingSessions: [{ date: D(1), sportId: "tennis", durationMin: 60, intensity: "moderate", status: "done" }],
    }).sessions;
    // Martes ya hecho: el miércoles queda pegado; el sábado no.
    expect(reasonsOf(byDate(sessions, D(2)))[0]).toEqual({ code: "available" });
    expect(reasonsOf(byDate(sessions, D(5)))[0]).toEqual({ code: "spread" });
  });
});

describe("razones — recuperación tras la exigente del domingo anterior", () => {
  it("el lunes después de una exigente del domingo es recovery", () => {
    const sessions = gen({ focusSportId: "swimming", targetDays: 3, context: { availableDates: [D(0), D(3), D(5)], prevHardDate: addDays(MON, -1) } }).sessions;
    const mon = byDate(sessions, D(0));
    expect(mon.intensity).toBe("easy");
    expect(reasonsOf(mon)).toContainEqual({ code: "recovery" });
  });
});
