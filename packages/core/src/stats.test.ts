import { describe, expect, it } from "vitest";
import { loadHistory, weekMinutes } from "./stats";
import type { SessionLog } from "./types";

const log = (date: string, durationMin: number, rpe?: number): SessionLog => ({ date, sportId: "swimming", durationMin, rpe, source: "tap" });
const MON = "2026-11-30";

describe("weekMinutes", () => {
  it("suma solo los registros de la semana, hasta el día indicado", () => {
    const logs = [log("2026-11-29", 99), log(MON, 40), log("2026-12-04", 30), log("2026-12-05", 50), log("2026-12-07", 99)];
    expect(weekMinutes(logs, MON)).toBe(120);
    expect(weekMinutes(logs, MON, "2026-12-04")).toBe(70);
  });
});

describe("loadHistory", () => {
  it("entrega la carga de las 2 semanas anteriores, en orden", () => {
    const logs = [log("2026-11-16", 60, 5), log("2026-11-25", 40, 7), log("2026-11-26", 20), log(MON, 999)];
    expect(loadHistory(logs, MON)).toEqual([
      { weekStart: "2026-11-16", load: 300 },
      { weekStart: "2026-11-23", load: 380 },
    ]);
  });
});
