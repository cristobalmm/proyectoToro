import { describe, expect, it } from "vitest";
import { parseLastProgression, progressionView } from "./progression-text";

const name = (id: string) => ({ swimming: "Natación" })[id] ?? id;

describe("progressionView", () => {
  it("subir minutos", () => {
    expect(progressionView({ direction: "up", change: "minutes", sportId: "swimming", from: 45, to: 50, weeks: 3 }, name)).toEqual({
      title: "Cumpliste 3 semanas seguidas",
      body: "¿Subimos tus sesiones de natación de 45 a 50 min? Subir de a poco es la forma recomendada de progresar, y 5 min no pasa tu tope de seguridad.",
      accept: "Subir a 50 min",
      key: "up-minutes-swimming-45-50",
    });
  });
  it("subir días", () => {
    const v = progressionView({ direction: "up", change: "days", from: 3, to: 4, weeks: 4 }, name);
    expect(v.title).toBe("Cumpliste 4 semanas seguidas");
    expect(v.accept).toBe("Subir a 4 días");
    expect(progressionView({ direction: "up", change: "days", from: 1, to: 2, weeks: 3 }, name).body).toContain("Te acerca a los 3 a 5 días");
  });
  it("volver atrás", () => {
    expect(progressionView({ direction: "down", change: "days", from: 4, to: 3, weeks: 2 }, name).accept).toBe("Volver a 3 días");
    expect(progressionView({ direction: "down", change: "minutes", sportId: "swimming", from: 50, to: 45, weeks: 2 }, name).body).toContain(
      "sesiones de natación de 50 a 45 min",
    );
  });
});

describe("parseLastProgression", () => {
  it("lee lo que guarda apply_progression", () => {
    expect(parseLastProgression({ direction: "up", change: "minutes", sportId: "swimming", from: 45, to: 50, at: "2026-11-20" })).toEqual({
      direction: "up", change: "minutes", sportId: "swimming", from: 45, to: 50, at: "2026-11-20",
    });
    expect(parseLastProgression({ direction: "up", change: "days", from: 3, to: 4, at: "2026-11-20" })).toEqual({
      direction: "up", change: "days", from: 3, to: 4, at: "2026-11-20",
    });
  });
  it("forma rara → null", () => {
    for (const raw of [null, "x", [], {}, { direction: "up", change: "minutes", from: 45, to: 50, at: "2026-11-20" }, { direction: "up", change: "days", from: 3, to: 4, at: "ayer" }]) {
      expect(parseLastProgression(raw)).toBeNull();
    }
  });
});
