import { applyOverrides, dayContexts } from "@coach/core";
import { describe, expect, it } from "vitest";
import { adjustmentLabel, adjustmentsOfWeek, fromRows, toEngineOverrides, toRows, type DayAdjustment, type StoredRow } from "./day-adjust";

const TODAY = "2026-12-08";
const adj = (a: Partial<DayAdjustment>): DayAdjustment => ({ date: "2026-12-10", choice: "none", facilities: [], includePrevDay: false, ...a });
/** Simula lo que guarda save_day_adjustment: filas de un día con su día de origen. */
const stored = (a: DayAdjustment): StoredRow[] =>
  toRows(a, TODAY).map((r) => ({ date_from: r.date, date_to: r.date, anchor_date: a.date, away: r.away, available_facilities: r.available_facilities, load: r.load, no_training: r.no_training }));

describe("ajustes del día: ida y vuelta", () => {
  it.each([
    adj({ choice: "away", facilities: ["pool"] }),
    adj({ choice: "away", facilities: ["court", "pool"] }),
    adj({ choice: "away" }),
    adj({ choice: "home" }),
    adj({ choice: "heavy" }),
    adj({ choice: "light" }),
    adj({ choice: "light", includePrevDay: true }),
    adj({ choice: "rest" }),
  ])("$choice se guarda y se vuelve a leer igual", (a) => {
    expect(fromRows(a.date, stored(a))).toEqual({ ...a, facilities: [...a.facilities].sort() });
  });

  it("'Sin ajuste' no guarda filas", () => {
    expect(toRows(adj({ choice: "none" }), TODAY)).toEqual([]);
  });

  it("'Carga normal' con víspera: dos filas de un día; la víspera no se guarda si ya pasó", () => {
    expect(toRows(adj({ choice: "light", includePrevDay: true }), TODAY).map((r) => r.date)).toEqual(["2026-12-09", "2026-12-10"]);
    expect(toRows(adj({ date: "2026-12-08", choice: "light", includePrevDay: true }), TODAY).map((r) => r.date)).toEqual(["2026-12-08"]);
  });

  it("los lugares extraños leídos de la BD se descartan", () => {
    const rows = stored(adj({ choice: "away", facilities: ["pool"] }));
    rows[0]!.available_facilities = ["pool", "sauna"];
    expect(fromRows("2026-12-10", rows).facilities).toEqual(["pool"]);
  });
});

describe("ajustes del día → motor", () => {
  const week = ["2026-12-09", "2026-12-10"];

  it("examen el jueves + 'Carga normal' con la víspera: miércoles y jueves sin restricción", () => {
    const ctx = dayContexts([{ category: "exam", startDate: "2026-12-10", endDate: "2026-12-10", allDay: true }], week);
    const out = applyOverrides(ctx, toEngineOverrides(stored(adj({ choice: "light", includePrevDay: true }))));
    expect([out["2026-12-09"]!.noHard, out["2026-12-10"]!.noHard, out["2026-12-10"]!.exam]).toEqual([false, false, false]);
  });

  it("lo elegido directamente para el miércoles gana sobre la víspera del jueves, aunque el jueves se guarde después", () => {
    const ctx = dayContexts([{ category: "exam", startDate: "2026-12-10", endDate: "2026-12-10", allDay: true }], week);
    const wednesday = stored(adj({ date: "2026-12-09", choice: "heavy" }));
    const thursday = stored(adj({ choice: "light", includePrevDay: true })); // guardado después
    const out = applyOverrides(ctx, toEngineOverrides([...wednesday, ...thursday]));
    expect(out["2026-12-09"]!.noHard).toBe(true);
    expect(out["2026-12-10"]!.noHard).toBe(false);
  });

  it("vacaciones del calendario + 'Fuera de casa, hay piscina'", () => {
    const ctx = dayContexts([{ category: "away", startDate: "2026-12-10", endDate: "2026-12-10", allDay: true }], ["2026-12-10"]);
    const out = applyOverrides(ctx, toEngineOverrides(stored(adj({ choice: "away", facilities: ["pool"] }))));
    expect(out["2026-12-10"]).toMatchObject({ away: true, facilities: ["pool"] });
  });
});

describe("adjustmentsOfWeek", () => {
  it("muestra el ajuste en su día y avisa de dónde viene la víspera", () => {
    const rows = [...stored(adj({ choice: "light", includePrevDay: true })), ...stored(adj({ date: "2026-12-11", choice: "rest" }))];
    const { byDay, derivedFrom } = adjustmentsOfWeek(rows);
    expect(Object.keys(byDay).sort()).toEqual(["2026-12-10", "2026-12-11"]);
    expect(derivedFrom).toEqual({ "2026-12-09": "2026-12-10" });
  });
});

describe("adjustmentLabel", () => {
  it("describe los lugares", () => {
    expect(adjustmentLabel(adj({ choice: "away", facilities: ["pool", "court"] }))).toBe("Fuera de casa, hay piscina y hay cancha de tenis");
    expect(adjustmentLabel(adj({ choice: "away", facilities: ["field", "gym"] }))).toBe("Fuera de casa, hay cancha de fútbol y hay gimnasio");
    expect(adjustmentLabel(adj({ choice: "rest" }))).toBe("No puedo entrenar");
  });
});
