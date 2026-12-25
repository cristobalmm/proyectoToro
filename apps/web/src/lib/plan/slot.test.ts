import { describe, expect, it } from "vitest";
import { buildTodayModel, type PlanSessionRow } from "./today-model";

const TODAY = "2026-12-09";
const row = (date: string, extra: Partial<PlanSessionRow> = {}): PlanSessionRow => ({
  id: `${date}-x`, date, sportId: "swimming", durationMin: 60, intensity: "moderate", status: "pending", ...extra,
});
const evening = [{ startMin: 18 * 60, endMin: 22 * 60 }];
const slotOf = (s: PlanSessionRow, nowMin = 600, windows: { startMin: number; endMin: number }[] = evening) =>
  buildTodayModel({
    weekStart: "2026-12-07", today: TODAY, sessions: [s], logs: [], sportNames: { swimming: "Natación" },
    freeTime: { windows: { [s.date]: windows }, nowMin },
  }).sessionsByDay[s.date]![0]!.slot;

describe("a qué hora cabe la sesión (ADR 0038)", () => {
  it("dice el primer hueco donde cabe entera", () => {
    expect(slotOf(row(TODAY))).toBe("Te cabe entre las 18:00 y las 22:00.");
    expect(slotOf(row("2026-12-11"), 600, [{ startMin: 480, endMin: 525 }, ...evening])).toBe("Te cabe entre las 18:00 y las 22:00.");
  });
  it("hoy, con el hueco ya empezado, dice hasta cuándo; si ya no alcanza, calla", () => {
    expect(slotOf(row(TODAY), 19 * 60)).toBe("Te cabe de aquí a las 22:00.");
    expect(slotOf(row(TODAY), 21 * 60 + 30)).toBeNull();
  });
  it("lo hecho y los días sin horarios no dicen nada", () => {
    expect(slotOf(row(TODAY, { status: "done" }))).toBeNull();
    expect(slotOf(row(TODAY), 600, [])).toBeNull();
  });
});
