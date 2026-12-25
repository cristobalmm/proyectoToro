import { describe, expect, it } from "vitest";
import type { GymRow } from "./gym";
import { mergeLoads, muscleHistory, sessionMuscles, SPORT_MUSCLES, type MuscleGroup } from "./muscles";
import type { SessionLog } from "./types";

// Lo esperado sale de docs/research/conocimiento-deportes.md §8.1–8.3 y del ADR 0039.
const row = (exercise: string): GymRow => ({ exercise, sets: 3, reps: 10, kg: 20 });
const log = (date: string, sportId: string, durationMin = 60): SessionLog => ({ date, sportId, durationMin, source: "manual" });
const sorted = (g: readonly MuscleGroup[]) => [...g].sort();

describe("músculos por deporte (§8.2)", () => {
  const table: [string, MuscleGroup[], MuscleGroup[]][] = [
    ["swimming", ["back", "chest", "shoulders", "arms"], ["core", "quads", "hamstrings", "calves"]],
    ["tennis", ["shoulders", "core", "quads", "calves"], ["arms", "hamstrings"]],
    ["football", ["quads", "hamstrings", "glutes", "calves"], []],
    ["hiking", ["quads", "glutes", "calves"], []],
    ["running", ["quads", "hamstrings", "glutes", "calves"], ["core"]],
  ];
  it.each(table)("%s carga los grupos principales y de apoyo de la tabla, y es cardio", (sport, main, support) => {
    const m = sessionMuscles(sport);
    expect(sorted(m.main)).toEqual(sorted(main));
    expect(sorted(m.support)).toEqual(sorted(support));
    expect(m.unknown).toBe(false);
    expect(SPORT_MUSCLES[sport]?.cardio).toBe(true);
  });

  it("la natación nunca marca core como principal, tampoco junto a otro deporte que lo usa de apoyo", () => {
    expect(sessionMuscles("swimming").main).not.toContain("core");
    const both = mergeLoads([sessionMuscles("swimming"), sessionMuscles("running")]);
    expect(both.main).not.toContain("core");
    expect(both.support).toContain("core");
  });

  it("peso corporal y un deporte desconocido quedan como no se sabe, sin grupos", () => {
    for (const sport of ["bodyweight", "curling", "constructor"])
      expect(sessionMuscles(sport)).toEqual({ main: [], support: [], unknown: true });
  });
});

describe("músculos del gimnasio (§8.3)", () => {
  it("sin ejercicios anotados no se sabe qué trabajó", () => {
    expect(sessionMuscles("gym", [])).toEqual({ main: [], support: [], unknown: true });
  });

  it("con un ejercicio escrito por el usuario queda unknown, pero conserva lo que sí se sabe", () => {
    const m = sessionMuscles("gym", [row("Curl de bíceps"), row("Mi ejercicio raro")]);
    expect(m).toEqual({ main: ["arms"], support: [], unknown: true });
  });

  it("con todos los ejercicios de la lista se sabe qué trabajó", () => {
    const m = sessionMuscles("gym", [row("Press militar"), row("Prensa de piernas"), row("Abdominales")]);
    expect(m).toEqual({ main: ["shoulders", "core", "quads"], support: [], unknown: false });
  });

  it("un grupo principal en un ejercicio no se repite como apoyo de otro", () => {
    const m = mergeLoads([{ main: ["back"], support: ["arms"] }, { main: ["arms"], support: ["back", "core"] }]);
    expect(m).toEqual({ main: ["back", "arms"], support: ["core"] });
  });
});

describe("muscleHistory", () => {
  it("guarda la última fecha de cada grupo principal, con ambos bordes incluidos y sin importar el orden", () => {
    const logs = [log("2026-12-07", "tennis"), log("2026-12-01", "swimming"), log("2026-11-30", "football"), log("2026-12-08", "football")];
    const h = muscleHistory(logs, [], "2026-12-01", "2026-12-07");
    expect(h.lastMain).toEqual({
      chest: "2026-12-01", back: "2026-12-01", arms: "2026-12-01",
      shoulders: "2026-12-07", core: "2026-12-07", quads: "2026-12-07", calves: "2026-12-07",
    });
    expect(h.hasUnknown).toBe(false);
  });

  it("junta los ejercicios del gimnasio por día y avisa cuando otro día no los tiene", () => {
    const gym = [{ date: "2026-12-02", rows: [row("Hip thrust")] }];
    expect(muscleHistory([log("2026-12-02", "gym")], gym, "2026-12-01", "2026-12-07")).toEqual({
      lastMain: { glutes: "2026-12-02" }, hasUnknown: false,
    });
    expect(muscleHistory([log("2026-12-03", "gym")], gym, "2026-12-01", "2026-12-07")).toEqual({ lastMain: {}, hasUnknown: true });
  });

  it("ignora los registros con duración inválida", () => {
    const logs = [log("2026-12-02", "swimming", 0), log("2026-12-02", "gym", Number.NaN)];
    expect(muscleHistory(logs, [], "2026-12-01", "2026-12-07")).toEqual({ lastMain: {}, hasUnknown: false });
  });
});
