import { describe, expect, it } from "vitest";
import { metricSlides, type MetricsInput } from "./metric-slides";

const base: MetricsInput = {
  theme: "swimming",
  consistency: { activeDays: 2, targetDays: 3, met: false },
  streak: 4,
  effort: { points: 820, avgPrev4: 700, weeksCounted: 4 },
  swim: { weekMeters: 1500, monthMeters: 4200, recentSecPer100m: 160, recentCount: 3, bestSecPer100m: 150, trendSecPer100m: -8 },
  swimMeters: { current: 1500, avgPrev4: 2000, weeksCounted: 4 },
  tennis: { sessions: 1, minutesByIntensity: { easy: 0, moderate: 60, hard: 30 } },
  tennisMinutes: { current: 90, avgPrev4: 60, weeksCounted: 2 },
};

describe("metricSlides", () => {
  it("constancia: días, racha y proporción", () => {
    const [c] = metricSlides(base);
    expect(c).toMatchObject({ value: "2 de 3", mark: "Racha: 4 semanas" });
    expect(c!.ratio).toBeCloseTo(2 / 3);
  });

  it("esfuerzo: sin semanas previas lo dice y no llena", () => {
    const [, e] = metricSlides({ ...base, effort: { points: 300, avgPrev4: null, weeksCounted: 0 } });
    expect(e).toMatchObject({ value: "300", ratio: 0, mark: "Sin semanas previas para comparar" });
  });

  it("natación: ritmo, metros y tendencia en palabras (nunca el signo)", () => {
    const [, , p] = metricSlides(base);
    expect(p).toMatchObject({ value: "2:40", label: "ritmo por 100 m" });
    expect(p!.mark).toBe("1.500 m esta semana · 8 s más rápido que el mes anterior");
    expect(p!.ratio).toBe(0.75);
    expect(p!.description).not.toContain("-8");
  });

  it("natación sin distancia: pide anotarla en vez de inventar un ritmo", () => {
    const [, , p] = metricSlides({ ...base, swim: { ...base.swim, recentSecPer100m: null, recentCount: 0, trendSecPer100m: null } });
    expect(p).toMatchObject({ value: "—", label: "anota la distancia para ver tu ritmo" });
  });

  it("tenis: minutos por intensidad y cancha llena al pasar el promedio", () => {
    const [, , p] = metricSlides({ ...base, theme: "tennis" });
    expect(p).toMatchObject({ value: "90", ratio: 1, mark: "Intensidad: 0 / 60 / 30 min (1/2/3)" });
  });

  it("cada lámina tiene un (i) completo", () => {
    for (const s of metricSlides(base)) {
      expect(s.info.what.length).toBeGreaterThan(20);
      expect(s.info.how.length).toBeGreaterThan(0);
      expect(s.info.limits.length).toBeGreaterThan(0);
    }
  });
});
