import { describe, expect, it } from "vitest";
import { adaptNote, easeNote } from "./adapt-note";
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

  it("una sesión sin marcar no es una falta: no afirma 'faltaste' (ADR 0035)", () => {
    expect(adaptNote(["unmarked"], false)).toBe("Reacomodé lo que queda de la semana porque quedó una sesión sin marcar.");
    expect(adaptNote(["unmarked", "extra_day"], true)).not.toContain("faltaste");
    expect(adaptNote(["missed", "unmarked", "extra_day"], false)).toBe(
      "Reacomodé lo que queda de la semana porque faltaste a una sesión, quedó una sesión sin marcar y entrenaste un día fuera del plan.",
    );
  });

  it("tras una exigente dice qué días bajaron (ADR 0036)", () => {
    const one = easeNote(["2026-12-26"]);
    expect(one).toBe("Bajé la intensidad de lo que tenías el sábado porque registraste una sesión exigente.");
    expect(easeNote(["2026-12-27", "2026-12-26"])).toContain("el sábado y el domingo");
    expect(planNoteOf(`${one} El resto del plan se mantiene.`)).toBe(one);
  });

  it("sin razones no hay nota (nunca afirma 'faltaste' por defecto)", () => {
    expect(adaptNote([], false)).toBeNull();
  });

  it.each([
    [["missed"], false],
    [["extra_day"], true],
    [["missed", "extra_day"], false],
    [["missed", "unmarked", "extra_day"], true],
  ] as const)("Hoy la recupera completa desde la explicación guardada (%j, igual=%s)", (reasons, unchanged) => {
    const note = adaptNote([...reasons], unchanged)!;
    expect(planNoteOf(`${note} Plan reacomodado desde hoy: 3 días a la semana.`)).toBe(note);
  });
});
