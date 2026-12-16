import { describe, expect, it } from "vitest";
import { COACH_TOOLS, coachSystemPrompt, PROPOSE_TOOLS, READ_TOOLS } from "./tools";

describe("tools del coach", () => {
  it("nombres únicos y todas las de propuesta incluidas", () => {
    const names = COACH_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([...READ_TOOLS, ...PROPOSE_TOOLS].map((t) => t.name));
    expect(names).toContain("propose_day_context");
    expect(names).toContain("propose_log_session");
    expect(names).toContain("propose_plan_change");
  });
  it("el prompt dice que las propuestas no están aplicadas hasta que la persona toque Aplicar", () => {
    const s = coachSystemPrompt({ name: "Cris", today: "2026-12-14", weekday: "lunes", context: {} });
    expect(s).toContain("propose_*");
    expect(s.toLowerCase()).toContain("nunca digas que algo ya quedó hecho");
    // 4.ª corrida: "lo registro ahora mismo" y "para llegar fresca".
    expect(s).toContain("te armo la tarjeta");
    expect(s).toContain("formas neutras");
    // Pedir confirmación antes de proponer duplicaba la tarjeta (primera corrida de pnpm eval, caso mover-tenis).
    expect(s).toContain("la tarjeta ES la confirmación");
  });
});
