import { sessionGuide, type SessionGuideInput } from "@coach/core";
import { describe, expect, it } from "vitest";
import { guideView } from "./guide-text";

const guide = (over: Partial<SessionGuideInput>, opts?: Parameters<typeof guideView>[2]) => {
  const input: SessionGuideInput = { sportId: "swimming", date: "2026-12-16", durationMin: 45, intensity: "moderate", ...over };
  return guideView(sessionGuide(input)!, input.sportId, opts);
};
const text = (v: ReturnType<typeof guide>) => JSON.stringify(v);

describe("qué hacer en la sesión", () => {
  it("natación con tu ritmo: series por distancia", () => {
    const v = guide({ swimSecPer100m: 160 });
    expect(v.parts.map((p) => [p.title, p.time])).toEqual([["Calentamiento", "5 min"], ["Parte principal", "35 min"], ["Vuelta a la calma", "5 min"]]);
    expect(v.parts[1]!.lines[1]).toBe("10 veces 100 m a ritmo medio, parejo, con 20 s de pausa.");
  });

  it("natación exigente sin ritmo conocido: series por tiempo", () => {
    expect(guide({ intensity: "hard" }).parts[1]!.lines[1]).toBe("10 veces 1 min rápido, con 30 s de pausa.");
  });

  it("un partido dura lo planificado y no se pide alargarlo", () => {
    const v = guide({ sportId: "football", durationMin: 60 });
    expect(v.parts[0]!.time).toBe("10 min antes de jugar");
    expect(v.parts[1]!.lines).toEqual(["60 min de partido. Dura lo que dura: no hace falta alargarlo."]);
  });

  it("gimnasio: dice tu último peso y lo que dejó fuera", () => {
    const v = guide({ sportId: "gym", lastMain: { quads: "2026-12-15", glutes: "2026-12-15" } }, { lastKg: { bench_press: 47.5 } });
    expect(text(v)).toContain("Press de banca: 3 series de 8 a 12 repeticiones. Último peso anotado: 47,5 kg.");
    expect(text(v)).not.toContain("Sentadilla");
    expect(text(v)).toContain("ya tuvo trabajo ayer u hoy");
  });

  it("si no se pudo leer el historial, no afirma qué no trabajaste", () => {
    const t = text(guide({ sportId: "gym" }, { historyFailed: true }));
    expect(t).toContain("No pudimos leer");
    expect(t).not.toContain("no aparecen como foco");
  });

  it("explica cómo se hace cada ejercicio propuesto, abierto para quien recién empieza (ADR 0045)", () => {
    const names = (v: ReturnType<typeof guide>) => v.how?.items.map((x) => x.name);
    const first = guide({ sportId: "gym", starting: true }, { starting: true });
    expect(first.how?.open).toBe(true);
    expect(first.how?.items.every((x) => x.text.length > 20)).toBe(true);
    expect(names(first)).toHaveLength(first.parts[1]!.lines.length);
    expect(text(first)).toContain("Parte con poco peso");
    expect(names(first)).not.toContain("Sentadilla");
    expect(guide({ sportId: "gym" }).how?.open).toBe(false);
    expect(guide({ sportId: "running" }).how).toBeUndefined();
  });

  it("no promete que la vuelta a la calma evite dolor o lesiones", () => {
    for (const sportId of ["swimming", "running", "hiking", "tennis", "football", "gym", "bodyweight"]) {
      expect(text(guide({ sportId }))).not.toMatch(/dolor|lesion/i);
    }
  });
});
