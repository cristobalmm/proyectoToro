import { describe, expect, it } from "vitest";
import type { PlannedSession } from "@coach/core";
import { planChanges } from "./plan-changes";

const NAMES = { swimming: "Natación", gym: "Gimnasio", tennis: "Tenis" };
// 2026-12-09 es miércoles.
const s = (date: string, sportId = "swimming", extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date, sportId, durationMin: 45, intensity: "moderate", status: "pending", ...extra,
});
const WED = "2026-12-09", FRI = "2026-12-11", SUN = "2026-12-13";
const diff = (before: PlannedSession[], after: PlannedSession[]) => planChanges({ before, after, today: WED, sportNames: NAMES });

describe("planChanges", () => {
  it("sin cambios no dice nada", () => {
    expect(diff([s(WED), s(FRI)], [s(FRI), s(WED)])).toBeNull();
  });

  it("otro deporte, un día que se libera y uno que se suma, en orden", () => {
    expect(diff([s(WED), s(FRI)], [s(SUN), s(WED, "gym")])).toBe(
      "miércoles, gimnasio (antes, natación); viernes, descanso (antes, natación); domingo, natación (antes, descanso)",
    );
  });

  it("mismo deporte: dice solo lo que cambió, minutos o intensidad", () => {
    expect(diff([s(WED)], [s(WED, "swimming", { durationMin: 40 })])).toBe("miércoles, natación, 40 min (antes, 45 min)");
    expect(diff([s(WED, "tennis", { intensity: "hard" })], [s(WED, "tennis")])).toBe("miércoles, tenis, intensidad moderada (antes, exigente)");
    expect(diff([s(WED, "swimming", { intensity: "hard" })], [s(WED, "swimming", { durationMin: 40, intensity: "easy" })])).toBe(
      "miércoles, natación, 40 min, intensidad suave (antes, 45 min, exigente)",
    );
  });

  it("no llama descanso a un día con otro entrenamiento hecho", () => {
    const done = s(WED, "tennis", { status: "done" });
    expect(diff([done, s(WED)], [done])).toBe("miércoles, ya no va natación");
    expect(diff([done], [done, s(WED)])).toBe("miércoles, se suma natación");
  });

  it("no cuenta lo pasado ni la sesión que cambiaste tú, pero sabe que ese día está ocupado", () => {
    const mine = s(FRI, "tennis");
    expect(diff([s("2026-12-08"), s(WED)], [s("2026-12-08", "gym"), s(WED)])).toBeNull();
    expect(planChanges({ before: [s(FRI)], after: [mine], ignore: [mine], today: WED, sportNames: NAMES })).toBe("viernes, ya no va natación");
  });

  it("un día ya entrenado fuera del plan tampoco es descanso", () => {
    expect(planChanges({ before: [s(WED)], after: [], trainedDates: [WED], today: WED, sportNames: NAMES })).toBe("miércoles, ya no va natación");
  });

  it("si moviste la única del día y el motor pone otra, no dice que se suma", () => {
    const old = s(SUN), moved = s(FRI);
    expect(planChanges({ before: [old], after: [moved, s(SUN, "gym")], ignore: [old, moved], today: WED, sportNames: NAMES })).toBe("domingo, gimnasio");
  });

  it("si solo cambia el plan B, lo dice", () => {
    const f = (alt: string) => s(SUN, "football", { alt: { sportId: alt, durationMin: 30 } });
    expect(diff([f("swimming")], [f("gym")])).toBe("domingo, football, plan B gimnasio (antes, plan B natación)");
  });

  it("varias el mismo día: nombra solo las que cambian", () => {
    expect(diff([s(FRI), s(FRI, "gym")], [s(FRI, "gym"), s(FRI, "tennis")])).toBe("viernes, tenis (antes, natación)");
    expect(diff([s(FRI), s(FRI, "gym")], [s(FRI, "tennis")])).toBe("viernes, tenis (antes, natación y gimnasio)");
  });

  it("un deporte sin nombre conocido no rompe el texto", () => {
    expect(planChanges({ before: [], after: [s(WED, "surf")], today: WED, sportNames: {} })).toBe("miércoles, surf (antes, descanso)");
  });
});
