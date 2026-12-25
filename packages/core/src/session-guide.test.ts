import { describe, expect, it } from "vitest";
import type { GymExerciseId } from "./gym";
import { EXERCISE_MUSCLES, type MuscleGroup } from "./muscles";
import { sessionGuide, type GuideStep, type SessionGuide, type SessionGuideInput } from "./session-guide";
import type { Intensity } from "./types";

// Lo esperado sale del ADR 0039 §2, de la investigación §8.4–8.5 y de los comentarios de los tipos.
const DATE = "2026-12-09";
const YESTERDAY = "2026-12-08";
const SPORTS = ["swimming", "running", "hiking", "tennis", "football", "gym", "bodyweight"];
const INTENSITIES: Intensity[] = ["easy", "moderate", "hard"];
const DURATIONS = Array.from({ length: 180 }, (_, i) => i + 1);

const guide = (sportId: string, durationMin: number, extra: Partial<SessionGuideInput> = {}): SessionGuide =>
  sessionGuide({ sportId, date: DATE, durationMin, intensity: "moderate", ...extra })!;
const mainPart = (g: SessionGuide) => g.parts.find((p) => p.kind === "main")!;
const exercises = (g: SessionGuide) => mainPart(g).steps.flatMap((s) => (s.code === "exercise" || s.code === "hold" ? [s.exercise] : []));

/** Recorre intensidades y duraciones, y devuelve los casos que no cumplen. */
const failing = (sports: string[], ok: (g: SessionGuide, min: number) => boolean, extra: Partial<SessionGuideInput> = {}) =>
  sports.flatMap((s) =>
    INTENSITIES.flatMap((intensity) =>
      DURATIONS.filter((min) => !ok(guide(s, min, { ...extra, intensity }), min)).map((min) => `${s} ${intensity} ${min}`),
    ),
  );

/** Minutos mínimos que ocupa un paso (la última pausa no hace falta). */
const stepMinutes = (s: GuideStep): number => {
  switch (s.code) {
    case "swim_time": return (s.reps * s.workSec + (s.reps - 1) * s.restSec) / 60;
    case "run_10_20_30": return s.blocks * 5 + (s.blocks - 1) * 2;
    // Cota baja nuestra: una serie de fuerza con su pausa no toma menos de 1 minuto.
    case "exercise": case "hold": return s.sets;
    default: return "minutes" in s ? s.minutes : 0;
  }
};
const fits = (g: SessionGuide) => mainPart(g).steps.reduce((t, s) => t + stepMinutes(s), 0) <= mainPart(g).minutes;

describe("partes de la sesión", () => {
  it("lo que no es outside suma la duración planificada, en todo deporte, intensidad y duración de 1 a 180", () => {
    expect(
      failing(SPORTS, (g, min) => g.parts.filter((p) => !p.outside).reduce((t, p) => t + p.minutes, 0) === min && g.parts.every((p) => p.minutes > 0)),
    ).toEqual([]);
  });

  it("en tenis y fútbol la parte principal dura exactamente lo planificado y se calienta antes, fuera de esos minutos", () => {
    expect(
      failing(["tennis", "football"], (g, min) => mainPart(g).minutes === min && !mainPart(g).outside && g.parts[0]!.kind === "warmup" && g.parts[0]!.outside),
    ).toEqual([]);
  });

  it("una sesión de una hora calienta 5 a 10 min y termina con unos 5 suaves", () => {
    for (const s of SPORTS) {
      const g = guide(s, 60);
      expect(g.parts.map((p) => p.kind)).toEqual(["warmup", "main", "cooldown"]);
      expect(g.parts[0]!.minutes).toBeGreaterThanOrEqual(5);
      expect(g.parts[0]!.minutes).toBeLessThanOrEqual(10);
      expect(g.parts[2]!.minutes).toBe(5);
    }
  });

  it("es null con una duración inválida o un deporte sin guía", () => {
    for (const durationMin of [0, -5, 30.5, Number.NaN])
      expect(sessionGuide({ sportId: "running", date: DATE, durationMin, intensity: "easy" })).toBeNull();
    expect(sessionGuide({ sportId: "curling", date: DATE, durationMin: 60, intensity: "easy" })).toBeNull();
  });
});

describe("los pasos caben en la parte principal", () => {
  it("trote, trekking, tenis y fútbol: los pasos caben en sus minutos", () => {
    expect(failing(["running", "hiking", "tennis", "football"], fits)).toEqual([]);
  });

  it("natación sin ritmo conocido: las series por tiempo caben en sus minutos", () => {
    expect(failing(["swimming"], fits)).toEqual([]);
  });

  it("natación con ritmo conocido: las series por distancia caben a ese ritmo desde 15 min", () => {
    const pace = 150;
    const ok = (g: SessionGuide, min: number) =>
      min < 15 ||
      mainPart(g).steps.reduce(
        (t, s) => t + (s.code === "swim_distance" ? (s.reps * s.distanceM * (pace / 100) + (s.reps - 1) * s.restSec) / 60 : stepMinutes(s)), 0,
      ) <= mainPart(g).minutes;
    expect(failing(["swimming"], ok, { swimSecPer100m: pace })).toEqual([]);
    expect(mainPart(guide("swimming", 45, { swimSecPer100m: pace })).steps.map((s) => s.code)).toContain("swim_distance");
  });

  it("fuerza: las series caben en sus minutos", () => {
    expect(failing(["gym", "bodyweight"], fits)).toEqual([]);
  });

  it("natación: la serie principal ocupa entre 1/3 y 2/3 de la sesión", () => {
    const outOfRange = [30, 45, 60, 90].filter((min) => {
      const set = mainPart(guide("swimming", min)).steps.find((s) => s.code === "swim_time")!;
      const share = stepMinutes(set) / min;
      return share < 1 / 3 || share > 2 / 3;
    });
    expect(outOfRange).toEqual([]);
  });
});

describe("ejercicios de fuerza", () => {
  it("propone 2 a 3 series de 8 a 12 repeticiones, sin repetir ejercicios", () => {
    const g = guide("gym", 60);
    expect(new Set(exercises(g)).size).toBe(exercises(g).length);
    for (const s of mainPart(g).steps) {
      expect(s).toMatchObject({ code: "exercise", reps: [8, 12] });
      if (s.code === "exercise") expect([2, 3]).toContain(s.sets);
    }
  });

  it("no propone ejercicios que cargan lo del día anterior si hay otros", () => {
    const legs: MuscleGroup[] = ["quads", "glutes", "hamstrings", "calves"];
    const g = guide("gym", 90, { lastMain: Object.fromEntries(legs.map((m) => [m, YESTERDAY])) });
    const loaded = exercises(g).flatMap((id) => EXERCISE_MUSCLES[id as GymExerciseId].main);
    expect(loaded.length).toBeGreaterThan(0);
    expect(loaded.filter((m) => legs.includes(m))).toEqual([]);
    expect(g.avoided).toEqual(expect.arrayContaining(["quads", "glutes"]));
    expect(g.avoided).not.toContain("chest");
  });

  it("lo trabajado hace dos días no se descarta", () => {
    expect(guide("gym", 90, { lastMain: { quads: "2026-12-07" } }).avoided).toEqual([]);
  });

  it("si todo se cargó ayer, igual propone algo y no dice que evitó grupos", () => {
    const all: MuscleGroup[] = ["chest", "back", "shoulders", "arms", "core", "glutes", "quads", "hamstrings", "calves"];
    const g = guide("bodyweight", 45, { lastMain: Object.fromEntries(all.map((m) => [m, YESTERDAY])) });
    expect(exercises(g).length).toBeGreaterThan(0);
    expect(g).toMatchObject({ avoided: [], focus: [] });
  });

  it("con poco tiempo prioriza el grupo que no trabajaste en 7 días", () => {
    const before = "2026-12-05";
    const lastMain = { chest: before, back: before, shoulders: before, arms: before, glutes: before, quads: before, hamstrings: before, calves: before };
    const g = guide("bodyweight", 20, { lastMain });
    expect(["plank", "crunch"]).toContain(exercises(g)[0]);
    expect(g.focus).toEqual(["core"]);
  });

  it("peso muerto, dominadas y fondos solo se proponen si ya se anotaron", () => {
    const hardOnes = ["deadlift", "pull_up", "dip"];
    const propose = (knownExercises: GymExerciseId[]) => exercises(guide("gym", 180, { knownExercises }));
    expect(propose([]).filter((e) => hardOnes.includes(e))).toEqual([]);
    expect(propose(["squat"]).filter((e) => hardOnes.includes(e))).toEqual([]);
    expect(propose(["deadlift"])).toContain("deadlift");
  });

  it("en peso corporal solo propone ejercicios que se pueden hacer en casa", () => {
    const home = ["push_up", "step_up", "plank", "lunge", "crunch"];
    expect(exercises(guide("bodyweight", 120, { knownExercises: ["deadlift", "pull_up", "dip"] })).filter((e) => !home.includes(e))).toEqual([]);
  });
});
