import { describe, expect, it } from "vitest";
import { calendarStatus } from "./status";

const NOW = Date.parse("2026-12-09T15:00:00Z");
const at = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();

describe("calendarStatus", () => {
  it("leído recién, en minutos, horas y días", () => {
    expect(calendarStatus({ last_synced_at: at(0), last_error: null, fail_count: 0 }, NOW).text).toBe("Leído recién.");
    expect(calendarStatus({ last_synced_at: at(12), last_error: null, fail_count: 0 }, NOW).text).toBe("Leído hace 12 min.");
    expect(calendarStatus({ last_synced_at: at(180), last_error: null, fail_count: 0 }, NOW).text).toBe("Leído hace 3 h.");
    expect(calendarStatus({ last_synced_at: at(3 * 1440), last_error: null, fail_count: 0 }, NOW).text).toBe("Leído hace 3 días.");
  });

  it("pendiente y con error", () => {
    expect(calendarStatus({ last_synced_at: null, last_error: null, fail_count: 0 }, NOW).tone).toBe("pending");
    const e = calendarStatus({ last_synced_at: at(600), last_error: "ics_http_404", fail_count: 2 }, NOW);
    expect(e.tone).toBe("error");
    expect(e.text).toContain("ya no funciona");
  });
});

describe("calendarStatus — bordes", () => {
  it("fallo sin código, reloj adelantado y cortes de unidad", () => {
    expect(calendarStatus({ last_synced_at: at(30), last_error: null, fail_count: 1 }, NOW).tone).toBe("ok");
    expect(calendarStatus({ last_synced_at: at(-5), last_error: null, fail_count: 0 }, NOW).text).toBe("Leído recién.");
    expect(calendarStatus({ last_synced_at: at(59), last_error: null, fail_count: 0 }, NOW).text).toBe("Leído hace 59 min.");
    expect(calendarStatus({ last_synced_at: at(60), last_error: null, fail_count: 0 }, NOW).text).toBe("Leído hace 1 h.");
  });
});
