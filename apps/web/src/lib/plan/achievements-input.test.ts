import { describe, expect, it } from "vitest";
import { logAchievementsOf, toFullLog, type LogRow } from "./achievements-input";

const row = (id: string, date: string, durationMin: number, over: Partial<LogRow> = {}): LogRow => ({
  id, date, sport_id: "tennis", duration_min: durationMin, distance_m: null, elevation_gain_m: null, route_name: null,
  source: "tap", planned_session_id: `p-${id}`, ...over,
});
const ctx = { today: "2026-12-10", weekStart: "2026-12-07", targetDays: 3, weekTargets: {} };

describe("toFullLog", () => {
  it("convierte números de texto y omite lo nulo; un origen desconocido queda como manual", () => {
    expect(toFullLog(row("a", "2026-12-08", 60, { sport_id: "swimming", distance_m: "1500", source: "otro" }))).toEqual({
      id: "a", date: "2026-12-08", sportId: "swimming", durationMin: 60, source: "manual", distanceM: 1500,
    });
  });
});

describe("logAchievementsOf", () => {
  // 9 h 50 min antes de esta semana; el registro del martes cruza las 10 h.
  const before = Array.from({ length: 59 }, (_, i) => row(`old${i}`, "2026-11-02", 10, { planned_session_id: null, source: "manual" }));
  it("la sesión tap de esta semana que cruza un hito lo lleva", () => {
    const out = logAchievementsOf([...before, row("t", "2026-12-08", 20)], true, ctx);
    expect(out["p-t"]?.milestones).toEqual([{ kind: "hours", hours: 10 }]);
    // Y lleva cómo cambió el toro (ADR 0030).
    expect(out["p-t"]?.bull).toMatchObject({ parts: ["head"], before: { head: 0 }, after: { head: 1 } });
  });
  it("historial incompleto: nada", () => {
    expect(logAchievementsOf([...before, row("t", "2026-12-08", 20)], false, ctx)).toEqual({});
  });
  it("si lo cruza un registro manual, no se destaca en ninguna tarjeta", () => {
    expect(logAchievementsOf([...before, row("m", "2026-12-08", 20, { source: "manual" })], true, ctx)).toEqual({});
  });
  it("una sesión de semanas anteriores no entra (su tarjeta ya no se muestra)", () => {
    expect(logAchievementsOf([...before, row("t", "2026-11-30", 20)], true, ctx)).toEqual({});
  });
});
