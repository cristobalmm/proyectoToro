import { describe, expect, it } from "vitest";
import { adaptNote } from "./adapt-note";
import { planNoteOf } from "./dates";

describe("adaptNote", () => {
  it("dice el porqué según las razones", () => {
    expect(adaptNote(["missed"], false)).toBe("Reacomodé lo que queda de la semana porque faltaste a una sesión.");
    expect(adaptNote(["extra_day"], false)).toBe("Reacomodé lo que queda de la semana porque entrenaste un día fuera del plan.");
    expect(adaptNote(["missed", "extra_day"], false)).toMatch(/faltaste a una sesión y entrenaste un día fuera del plan\.$/);
  });

  it("si el plan quedó igual, no dice 'reacomodé'", () => {
    expect(adaptNote(["missed"], true)).toBe("Revisé tu semana porque faltaste a una sesión; el resto del plan se mantiene.");
  });

  it("sin razones no hay nota (nunca afirma 'faltaste' por defecto)", () => {
    expect(adaptNote([], false)).toBeNull();
  });

  it.each([
    [["missed"], false],
    [["extra_day"], true],
    [["missed", "extra_day"], false],
  ] as const)("Hoy la recupera completa desde la explicación guardada (%j, igual=%s)", (reasons, unchanged) => {
    const note = adaptNote([...reasons], unchanged)!;
    expect(planNoteOf(`${note} Plan reacomodado desde hoy: 3 días a la semana.`)).toBe(note);
  });
});
