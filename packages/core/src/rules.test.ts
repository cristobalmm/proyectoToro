import { describe, expect, it } from "vitest";
import { RULES } from "./rules";

// Test de ejemplo de la fase 0: confirma que Vitest corre en el monorepo.
// En la fase 2, el subagente test-writer escribe aquí los tests reales (TDD).
describe("RULES", () => {
  it("exige al menos un día de descanso por semana", () => {
    expect(RULES.minRestDaysPerWeek).toBeGreaterThanOrEqual(1);
  });

  it("limita el aumento de carga semanal a un valor conservador", () => {
    expect(RULES.maxWeeklyLoadIncrease).toBeGreaterThan(0);
    expect(RULES.maxWeeklyLoadIncrease).toBeLessThanOrEqual(0.15);
  });
});
