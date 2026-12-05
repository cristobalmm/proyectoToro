import { describe, expect, it } from "vitest";
import { buildTodayModel } from "./today-model";

const base = { weekStart: "2026-12-07", today: "2026-12-09", goal: 150, sessions: [], logs: [], sportNames: {} };

describe("buildTodayModel — días ajustables", () => {
  it("solo desde hoy hasta el domingo se pueden ajustar", () => {
    const m = buildTodayModel(base);
    expect(m.days.map((d) => d.editable)).toEqual([false, false, true, true, true, true, true]);
  });

  it("marca el ajuste del día y de dónde viene una víspera", () => {
    const m = buildTodayModel({
      ...base,
      adjustments: { "2026-12-10": { date: "2026-12-10", choice: "light", facilities: [], includePrevDay: true } },
      derivedFrom: { "2026-12-09": "2026-12-10" },
    });
    expect(m.days.find((d) => d.date === "2026-12-10")?.adjustment?.choice).toBe("light");
    expect(m.days.find((d) => d.date === "2026-12-09")?.derivedFrom).toBe("2026-12-10");
  });
});
