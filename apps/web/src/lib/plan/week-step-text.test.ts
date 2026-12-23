import type { WeekStep } from "@coach/core";
import { describe, expect, it } from "vitest";
import { streakLine, weekStepTitle } from "./week-step-text";

const step = (o: Partial<WeekStep>): WeekStep => ({ kind: "day", daysBefore: 1, daysAfter: 2, targetDays: 4, streakBefore: 3, streakAfter: 3, ...o });

describe("titular de lo que sumó la sesión", () => {
  it("al cumplir la meta dice la racha nueva", () => {
    expect(weekStepTitle(step({ kind: "goal", streakBefore: 3, streakAfter: 4 }))).toBe("Cerraste el aro: racha de 4 semanas");
  });
  it("la primera semana cumplida parte la racha", () => {
    expect(weekStepTitle(step({ kind: "goal", streakBefore: 0, streakAfter: 1 }))).toBe("Cerraste el aro: parte tu racha");
  });
  it("con la racha en su tope no dice que subió", () => {
    expect(weekStepTitle(step({ kind: "goal", streakBefore: 52, streakAfter: 52 }))).toBe("Cerraste el aro de esta semana");
  });
  it("otra sesión del mismo día no se cuenta como un día más", () => {
    expect(weekStepTitle(step({ kind: "same_day" }))).toContain("no días");
  });
  it("sin meta, distingue un día nuevo de otra sesión del mismo día", () => {
    expect(weekStepTitle(step({ kind: "no_goal", targetDays: 0 }))).toBe("Un día más");
    expect(weekStepTitle(step({ kind: "no_goal", targetDays: 0, daysBefore: 2 }))).toContain("no días");
  });
  it("un día bajo la meta y un día extra se distinguen", () => {
    expect(weekStepTitle(step({}))).toBe("Un día más");
    expect(weekStepTitle(step({ kind: "extra" }))).toBe("Un día extra");
  });
});

describe("racha del encabezado", () => {
  it("sin racha no dice nada", () => expect(streakLine(0)).toBeNull());
  it("singular y plural", () => {
    expect(streakLine(1)).toBe("Racha: 1 semana");
    expect(streakLine(5)).toBe("Racha: 5 semanas");
  });
});
