import { describe, expect, it } from "vitest";
import type { GymSessionFact } from "@coach/core";
import { gymCardView } from "./gym-card-text";
import { sourceLinks } from "./sources";

const fact = (over: Partial<GymSessionFact>): GymSessionFact => ({
  volume: 0, bodyweightRows: 0, previous: null, newBests: [], firstWithWeight: [], worked: [], ...over,
});

describe("gymCardView", () => {
  it("volumen con comparación y aclaración", () => {
    const v = gymCardView(fact({ volume: 4250, previous: { date: "2026-12-03", volume: 3900, sessions: 1 }, bodyweightRows: 2 }), 3);
    expect(v.volume).toEqual({
      text: "4.250 kg movidos",
      compare: "350 kg más que tu última sesión con kg (el jueves 3 de diciembre: 3.900 kg).",
      note: "Series por repeticiones por kg de cada ejercicio, sumados. Es carga de entrenamiento, no fuerza; si esa vez hiciste otra rutina, la comparación dice poco. No incluye 2 filas con tu peso corporal.",
    });
  });
  it("menos que la vez anterior, igual, y sin anterior", () => {
    expect(gymCardView(fact({ volume: 1000, previous: { date: "2026-12-03", volume: 1500, sessions: 1 } }), 1).volume?.compare).toBe(
      "500 kg menos que tu última sesión con kg (el jueves 3 de diciembre: 1.500 kg).",
    );
    expect(gymCardView(fact({ volume: 1000, previous: { date: "2026-12-03", volume: 1000, sessions: 1 } }), 1).volume?.compare).toBe(
      "Igual que tu última sesión con kg (el jueves 3 de diciembre).",
    );
    expect(gymCardView(fact({ volume: 1000 }), 1).volume).toEqual({
      text: "1.000 kg movidos",
      compare: null,
      note: "Series por repeticiones por kg de cada ejercicio, sumados. Es carga de entrenamiento, no fuerza.",
    });
  });
  it("si ese día hubo varias sesiones, lo dice", () => {
    expect(gymCardView(fact({ volume: 3000, previous: { date: "2026-12-03", volume: 2500, sessions: 2 } }), 1).volume?.compare).toBe(
      "500 kg más que tus sesiones con kg del jueves 3 de diciembre (2.500 kg entre las 2).",
    );
    expect(gymCardView(fact({ volume: 2500, previous: { date: "2026-12-03", volume: 2500, sessions: 2 } }), 1).volume?.compare).toBe(
      "Igual que tus sesiones con kg del jueves 3 de diciembre (2.500 kg).",
    );
  });
  it("sin volumen (solo peso corporal o sin filas): no hay sección de volumen", () => {
    expect(gymCardView(fact({ bodyweightRows: 3 }), 3).volume).toBeNull();
  });
  it("mejores pesos y primeras veces", () => {
    const v = gymCardView(
      fact({ newBests: [{ exercise: "Sentadilla", kg: 82.5, previousKg: 80 }], firstWithWeight: ["Remo con mancuerna", "Hip thrust"] }),
      3,
    );
    expect(v.bests).toEqual([
      "Nuevo mejor peso en sentadilla: 82,5 kg (antes 80 kg).",
      "Primera vez con peso anotado: Remo con mancuerna, Hip thrust. Desde la próxima podrás compararte.",
    ]);
  });
  it("músculos solo de los ejercicios con fuente, con aviso si hay otros", () => {
    const v = gymCardView(
      fact({ worked: [{ exercise: "Press de banca", muscles: ["pectoral mayor", "tríceps"], source: "F39" }] }),
      2,
    );
    expect(v.worked).toEqual({
      title: "Qué trabajaste",
      groups: [{ label: "Press de banca", muscles: ["pectoral mayor", "tríceps"] }],
      caveat: "Solo los ejercicios que tienen estudios; de los demás no decimos qué trabajan.",
      sources: sourceLinks(["F39"]),
    });
    expect(gymCardView(fact({ worked: [] }), 2).worked).toBeNull();
  });
});
