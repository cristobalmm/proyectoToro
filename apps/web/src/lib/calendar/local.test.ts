import { describe, expect, it } from "vitest";
import { allDayToStored, localParts, toDayEvent, zonedToInstant } from "./local";

const TZ = "America/Santiago";

describe("zonas horarias", () => {
  it("localParts en Santiago (verano, UTC-3)", () => {
    expect(localParts(new Date("2026-12-09T12:30:00Z"), TZ)).toEqual({ date: "2026-12-09", min: 9 * 60 + 30 });
  });

  it("zonedToInstant es el inverso de localParts, en verano e invierno", () => {
    expect(zonedToInstant("2026-12-09", 9 * 60 + 30, TZ).toISOString()).toBe("2026-12-09T12:30:00.000Z");
    expect(zonedToInstant("2026-07-09", 9 * 60, TZ).toISOString()).toBe("2026-07-09T13:00:00.000Z");
  });

  it("un evento a las 22:00 de Santiago cae en el día local correcto aunque en UTC ya sea mañana", () => {
    const e = toDayEvent({ allDay: false, startsAt: "2026-12-10T01:00:00Z", endsAt: "2026-12-10T02:30:00Z", category: "busy" }, TZ);
    expect(e).toMatchObject({ startDate: "2026-12-09", endDate: "2026-12-09", startMin: 22 * 60, endMin: 23 * 60 + 30 });
  });

  it("día completo: ida y vuelta sin correrse de día", () => {
    const stored = allDayToStored("2026-12-18", "2026-12-20");
    expect(stored).toEqual({ startsAt: "2026-12-18T00:00:00.000Z", endsAt: "2026-12-21T00:00:00.000Z" });
    expect(toDayEvent({ allDay: true, ...stored, category: "away" }, TZ)).toEqual({
      category: "away", allDay: true, startDate: "2026-12-18", endDate: "2026-12-20",
    });
  });
});
