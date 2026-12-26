import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import type { GymExerciseId } from "./gym";
import type { MuscleGroup } from "./muscles";
import { generatePlanV2, validatePlanV2 } from "./planner";
import type { GeneratePlanV2Input, PlanContextV2 } from "./planner";
import { sessionGuide, type SessionGuide, type SessionGuideInput } from "./session-guide";
import { validateSetup, type SetupInput } from "./setup";
import { isStarting, STARTING, startingDuration, type Experience } from "./starting";
import type { Intensity, PlannedSession, SessionLog } from "./types";

// Semana de referencia: lunes 2026-12-07 … domingo 2026-12-13.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo

describe("isStarting", () => {
  const TODAY = "2026-12-09";
  const log = (date: string, durationMin = 30): SessionLog => ({ date, sportId: "swimming", durationMin, source: "manual" });
  /** `n` registros válidos, uno por día, desde ayer hacia atrás. */
  const logs = (n: number) => Array.from({ length: n }, (_, i) => log(addDays(TODAY, -1 - i)));

  it("expone las constantes de la etapa inicial", () => {
    expect(STARTING).toEqual({ SESSIONS: 8, WEEKS: 3, DAYS: 30, MAX_MIN: 30, HIKING_MIN: 60 });
  });

  it("quien recién parte está empezando con 0 y con 7 registros, y deja de estarlo con 8", () => {
    expect(isStarting("beginner", [], TODAY)).toBe(true);
    expect(isStarting("beginner", logs(7), TODAY)).toBe(true);
    expect(isStarting("beginner", logs(8), TODAY)).toBe(false);
    expect(isStarting("beginner", logs(12), TODAY)).toBe(false);
  });

  it("es falso siempre si ya entrena o no se sabe su experiencia", () => {
    for (const experience of ["regular", null, undefined] as const) {
      expect(isStarting(experience, [], TODAY)).toBe(false);
      expect(isStarting(experience, logs(3), TODAY)).toBe(false);
    }
  });

  it("cuenta el registro de hace 30 días, pero no el de hace 31", () => {
    expect(isStarting("beginner", [...logs(7), log(addDays(TODAY, -30))], TODAY)).toBe(false);
    expect(isStarting("beginner", [...logs(7), log(addDays(TODAY, -31))], TODAY)).toBe(true);
  });

  it("no cuenta los registros de hoy, futuros ni inválidos", () => {
    const ignored = [log(TODAY), log(addDays(TODAY, 1)), log(addDays(TODAY, -2), 0), log(addDays(TODAY, -2), Number.NaN)];
    expect(isStarting("beginner", [...logs(7), ...ignored], TODAY)).toBe(true);
  });
});

describe("startingDuration", () => {
  it("al empezar, limita a 30 min sin alargar lo que ya es más corto", () => {
    expect(startingDuration("swimming", 45, "beginner")).toBe(30);
    expect(startingDuration("gym", 30, "beginner")).toBe(30);
    expect(startingDuration("running", 20, "beginner")).toBe(20);
  });

  it("al empezar, el trekking se limita a 60 min", () => {
    expect(startingDuration("hiking", 180, "beginner")).toBe(60);
    expect(startingDuration("hiking", 45, "beginner")).toBe(45);
  });

  it("tenis y fútbol duran lo mismo aunque recién empieces", () => {
    expect(startingDuration("tennis", 90, "beginner")).toBe(90);
    expect(startingDuration("football", 60, "beginner")).toBe(60);
  });

  it("si no eres principiante, conserva la duración por defecto", () => {
    for (const experience of ["regular", null, undefined] as (Experience | null)[]) {
      expect(startingDuration("swimming", 45, experience)).toBe(45);
      expect(startingDuration("hiking", 180, experience)).toBe(180);
    }
  });
});

describe("validateSetup — experiencia", () => {
  const setup = (extra: Partial<SetupInput> = {}): SetupInput => ({
    targetDaysPerWeek: 3,
    focusSportId: "swimming",
    sports: [{ sportId: "swimming", typicalDurationMin: 45 }],
    availability: [0, 2, 4].map((weekday) => ({ weekday, parts: ["morning"] })),
    ...extra,
  });

  it("no la revisa si no viene, y acepta las dos opciones válidas", () => {
    for (const input of [setup(), setup({ experience: undefined }), setup({ experience: "beginner" }), setup({ experience: "regular" })])
      expect(validateSetup(input)).toEqual({ ok: true, errors: [], warnings: [] });
  });

  it("pide responderla si viene vacía o con un valor desconocido", () => {
    for (const experience of [null, "", "expert"]) {
      const r = validateSetup(setup({ experience: experience as Experience | null }));
      expect(r.ok).toBe(false);
      expect(r.errors).toEqual([{ code: "no_experience", field: "experience" }]);
    }
  });
});

describe("generatePlanV2 — al empezar", () => {
  type Input = Omit<GeneratePlanV2Input, "context"> & { context?: Partial<PlanContextV2> };
  const contextOf = (o: Input): PlanContextV2 => ({ weekStart: MON, fromDate: MON, availableDates: datesOfWeek(MON), ...o.context });
  const gen = (o: Input) => generatePlanV2({ ...o, context: contextOf(o) });
  const codes = (s: PlannedSession): string[] => (s.reasons ?? []).map((r) => r.code);

  const SWIM = { sportId: "swimming", typicalDurationMin: 45 };
  const TENNIS = { sportId: "tennis", typicalDurationMin: 60 };
  const GYM = { sportId: "gym", typicalDurationMin: 30 };
  const RUN = { sportId: "running", typicalDurationMin: 30 };
  const HARD_MONDAY: PlannedSession = { date: D(0), sportId: "swimming", durationMin: 45, intensity: "hard", status: "done" };

  const LONG: Input = { targetDays: 4, sports: [SWIM], focusSportId: "swimming", context: { recentMaxMin: { swimming: 60 } } };
  const STRETCH: Input = { targetDays: 4, sports: [RUN], focusSportId: "running", context: { recentMaxMin: { running: 30 } } };
  const AFTER_HARD: Input = {
    targetDays: 3, sports: [SWIM], existingSessions: [HARD_MONDAY], context: { fromDate: D(1), availableDates: [D(1), D(3)] },
  };
  const CASES: Record<string, Input> = {
    "un deporte": { targetDays: 3, sports: [SWIM] },
    "varios deportes con foco": { targetDays: 5, sports: [SWIM, TENNIS, GYM], focusSportId: "swimming" },
    "la meta máxima": { targetDays: 7, sports: [SWIM, TENNIS] },
    "sesión larga posible": LONG,
    "tope que apenas deja crecer": STRETCH,
    "semana con examen": { targetDays: 3, sports: [SWIM, TENNIS], context: { lightDates: [D(0), D(1), D(2)] } },
    "después de una exigente": AFTER_HARD,
  };

  it.each(Object.entries(CASES))("todo es suave, sin exigentes ni larga, y pasa la validación: %s", (_name, input) => {
    const { sessions } = gen({ ...input, starting: true });
    expect(sessions.length).toBeGreaterThan(0);
    for (const s of sessions) {
      expect(s.intensity).toBe("easy");
      expect(["base", "recovery"]).toContain(s.purpose);
      expect(codes(s).filter((c) => ["hard", "long", "stretch", "moderate"].includes(c))).toEqual([]);
      expect(codes(s).filter((c) => c === "starting" || c === "recovery")).toEqual([s.purpose === "recovery" ? "recovery" : "starting"]);
    }
    expect(validatePlanV2([...(input.existingSessions ?? []), ...sessions], contextOf(input))).toMatchObject({ ok: true, blocks: [], warnings: [] });
  });

  it.each(Object.entries(CASES))("conserva los días, deportes y duraciones base: %s", (_name, input) => {
    const normal = gen(input);
    const starting = gen({ ...input, starting: true });
    const typical = (s: PlannedSession) => input.sports.find((x) => x.sportId === s.sportId)!.typicalDurationMin;
    expect(starting.shortBy).toBe(normal.shortBy);
    expect(starting.sessions.map((s) => [s.date, s.sportId, s.durationMin])).toEqual(
      normal.sessions.map((s) => [s.date, s.sportId, s.purpose === "long" ? typical(s) : s.durationMin]),
    );
  });

  it("el día siguiente a una exigente registrada sigue siendo de recuperación", () => {
    const { sessions } = gen({ ...AFTER_HARD, starting: true });
    expect(sessions.map((s) => [s.date, s.purpose])).toEqual([[D(1), "recovery"], [D(3), "base"]]);
    expect(codes(sessions[0]!)).toContain("recovery");
    expect(codes(sessions[0]!)).not.toContain("starting");
    expect(codes(sessions[1]!)).toContain("starting");
  });

  it("sin la opción, o en falso, el plan mantiene sus exigentes, moderadas, larga e invitación a crecer", () => {
    for (const input of Object.values(CASES)) expect(gen({ ...input, starting: false })).toEqual(gen(input));
    const all = Object.values(CASES).flatMap((input) => gen(input).sessions.flatMap(codes));
    expect(all).toEqual(expect.arrayContaining(["hard", "moderate", "long", "stretch"]));
    expect(all).not.toContain("starting");
  });
});

describe("sessionGuide — al empezar", () => {
  const INTENSITIES: Intensity[] = ["easy", "moderate", "hard"];
  const DURATIONS = Array.from({ length: 180 }, (_, i) => i + 1);
  const TECHNICAL: GymExerciseId[] = ["squat", "bench_press", "hip_thrust", "overhead_press", "deadlift", "pull_up", "dip"];
  const BEFORE = "2026-12-05";
  /** Todo trabajado hace unos días, menos el pecho. */
  const ONLY_CHEST_LEFT: Partial<Record<MuscleGroup, string>> = Object.fromEntries(
    ["back", "shoulders", "arms", "core", "glutes", "quads", "hamstrings", "calves"].map((g) => [g, BEFORE]),
  );

  const guide = (sportId: string, extra: Partial<SessionGuideInput> = {}): SessionGuide =>
    sessionGuide({ sportId, date: "2026-12-09", durationMin: 60, intensity: "moderate", ...extra })!;
  /** La guía en cada intensidad y duración de 1 a 180. */
  const all = (sportId: string, extra: Partial<SessionGuideInput> = {}) =>
    INTENSITIES.flatMap((intensity) => DURATIONS.map((durationMin) => ({ durationMin, g: guide(sportId, { ...extra, intensity, durationMin }) })));
  const steps = (g: SessionGuide) =>
    g.parts.filter((p) => p.kind === "main").flatMap((p) => p.steps.flatMap((s) => (s.code === "exercise" || s.code === "hold" ? [s] : [])));
  const names = (g: SessionGuide): string[] => steps(g).map((s) => s.exercise);

  it.each(["gym", "bodyweight"])("%s: entre 1 y 4 ejercicios de máximo 2 series, y las partes suman la duración", (sportId) => {
    const failing = all(sportId, { starting: true }).filter(({ durationMin, g }) => {
      const list = steps(g);
      return (
        list.length < 1 || list.length > 4 || list.some((s) => s.sets < 1 || s.sets > 2) ||
        g.parts.filter((p) => !p.outside).reduce((t, p) => t + p.minutes, 0) !== durationMin
      );
    });
    expect(failing.map((x) => x.durationMin)).toEqual([]);
  });

  it("gimnasio: no propone ejercicios técnicos que nunca anotaste, tampoco si lo demás se cargó ayer", () => {
    const tired = { back: "2026-12-08", core: "2026-12-08", arms: "2026-12-08" };
    const proposed = [{}, ONLY_CHEST_LEFT, tired].flatMap((lastMain) => all("gym", { starting: true, lastMain }).flatMap(({ g }) => names(g)));
    expect(proposed.filter((e) => (TECHNICAL as string[]).includes(e))).toEqual([]);
  });

  it("gimnasio: un ejercicio técnico que ya anotaste sí se puede proponer, y no habilita los demás", () => {
    const proposed = names(guide("gym", { starting: true, knownExercises: ["deadlift"] }));
    expect(proposed).toContain("deadlift");
    expect(proposed.filter((e) => (TECHNICAL as string[]).includes(e))).toEqual(["deadlift"]);
  });

  it("gimnasio: si falta trabajar el pecho, propone flexiones", () => {
    expect(names(guide("gym", { starting: true, lastMain: ONLY_CHEST_LEFT }))).toContain("push_up");
  });

  it("los deportes que no son de fuerza tienen la misma guía", () => {
    for (const sportId of ["swimming", "running", "hiking", "tennis", "football"])
      expect(all(sportId, { starting: true })).toEqual(all(sportId));
  });

  it("sin la opción, la guía no cambia y las flexiones nunca aparecen en el gimnasio", () => {
    for (const sportId of ["gym", "bodyweight"]) expect(all(sportId, { starting: false })).toEqual(all(sportId));
    const proposed = [{}, ONLY_CHEST_LEFT].flatMap((lastMain) => all("gym", { lastMain }).flatMap(({ g }) => names(g)));
    expect(proposed).not.toContain("push_up");
    expect(proposed).toContain("squat");
  });
});

describe("isStarting — con la meta de días", () => {
  const logs = (n: number): SessionLog[] =>
    Array.from({ length: n }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, "0")}`, sportId: "running", durationMin: 30, source: "tap" }));
  it("con meta 1 o 2 bastan 3 semanas de la meta; con más, siguen siendo 8", () => {
    const at = (n: number, target: number) => isStarting("beginner", logs(n), "2026-12-20", target);
    expect([at(2, 1), at(3, 1)]).toEqual([true, false]);
    expect([at(5, 2), at(6, 2)]).toEqual([true, false]);
    expect([at(7, 3), at(8, 3)]).toEqual([true, false]);
    expect([at(7, 6), at(8, 6)]).toEqual([true, false]);
  });
});
