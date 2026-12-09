import { describe, expect, it } from "vitest";
import { progressHeadline } from "./progress-text";

const base = { completedWeeks: 4, metCount: 2, avgDays: 2.5, avgMinutes: 120, trend: null, hasHistory: true } as const;

describe("progressHeadline", () => {
  it("usa coma decimal y habla de días, no de minutos", () => {
    expect(progressHeadline({ ...base }, 8)).toBe(
      "En las últimas 4 semanas cumpliste tu meta actual de días 2 veces, con un promedio de 2,5 días por semana.",
    );
  });

  it("singular: 1 día por semana y 1 vez", () => {
    expect(progressHeadline({ ...base, metCount: 1, avgDays: 1, completedWeeks: 1 }, 8)).toBe(
      "En tu última semana cumpliste tu meta actual de días 1 vez, con un promedio de 1 día por semana.",
    );
  });

  it("sin semanas cumplidas lo dice sin adornos", () => {
    expect(progressHeadline({ ...base, metCount: 0, avgDays: 1.5 }, 8)).toBe(
      "En las últimas 4 semanas aún no cumples tu meta actual de días. Promedias 1,5 días por semana.",
    );
  });

  it("tendencia a la baja, siendo directo", () => {
    expect(progressHeadline({ ...base, trend: "down" }, 8)).toContain("Siendo directo: tus semanas recientes tienen, en promedio, menos días");
  });

  it("sin semanas terminadas, con y sin historial", () => {
    expect(progressHeadline({ ...base, completedWeeks: 0, metCount: 0 }, 8)).toMatch(/^No registras sesiones en las últimas 8 semanas/);
    expect(progressHeadline({ ...base, completedWeeks: 0, metCount: 0, hasHistory: false }, 8)).toMatch(/^Todavía no terminas tu primera semana/);
  });
});
