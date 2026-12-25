import { describe, expect, it } from "vitest";
import type { GymRow } from "./gym";
import type { SessionLog } from "./types";
import { recapWeekStart, weekRecap } from "./week-recap";

// Lo esperado sale del ADR 0039 (§3 y §4) y de la investigación §8.6.
const MON = "2026-12-07";
const SUN = "2026-12-13";
const log = (date: string, sportId: string, durationMin = 60): SessionLog => ({ date, sportId, durationMin, source: "manual" });
const row = (exercise: string): GymRow => ({ exercise, sets: 3, reps: 10, kg: 20 });
const recap = (logs: SessionLog[], extra: Partial<Parameters<typeof weekRecap>[0]> = {}) =>
  weekRecap({ weekStart: MON, today: SUN, logs, gym: [], targetDays: 3, ...extra });

describe("recapWeekStart", () => {
  it.each([
    ["domingo sin pendiente: la semana que termina", "2026-12-13", false, "2026-12-07"],
    ["domingo con pendiente: todavía no se cierra", "2026-12-13", true, null],
    ["lunes: la semana anterior", "2026-12-14", false, "2026-12-07"],
    ["martes: la semana anterior", "2026-12-15", false, "2026-12-07"],
    ["miércoles: no aparece", "2026-12-16", false, null],
    ["lunes que cruza de año", "2027-01-04", false, "2026-12-28"],
  ])("%s", (_name, today, pending, expected) => {
    expect(recapWeekStart(today, pending)).toBe(expected);
  });
});

describe("weekRecap", () => {
  it("una semana sin registros es null, aunque haya en las semanas vecinas o ejercicios sueltos", () => {
    expect(recap([])).toBeNull();
    expect(
      recap([log("2026-12-06", "tennis"), log("2026-12-14", "tennis")], {
        today: "2026-12-15",
        gym: [{ date: MON, rows: [row("Sentadilla")] }],
      }),
    ).toBeNull();
  });

  it("cuenta lo que trabajaste cada día: gimnasio, trekking y natación", () => {
    const r = recap([log(SUN, "swimming", 40), log(MON, "gym", 50), log("2026-12-09", "hiking", 120)], {
      gym: [{ date: MON, rows: [row("Press de banca"), row("Press de banca")] }],
    })!;
    expect(r.days.map((d) => [d.date, d.sports.map((s) => s.sportId)])).toEqual([
      [MON, ["gym"]], ["2026-12-09", ["hiking"]], [SUN, ["swimming"]],
    ]);
    expect(r.days[0]!.sports[0]!.exercises).toEqual(["Press de banca"]);
    expect(r).toMatchObject({ weekStart: MON, activeDays: 3, targetDays: 3, met: true, minutes: 210, cardioDays: 2, strengthDays: 1 });
    expect(r.main.find((m) => m.group === "chest")?.days).toBe(2);
    expect(r.main.map((m) => m.group)).not.toContain("core");
    expect(r.supportOnly).toContain("core");
    expect(r.untouched).toEqual([]);
  });

  it("met solo con la meta cumplida: un día menos no alcanza", () => {
    const two = [log(MON, "tennis"), log("2026-12-08", "tennis")];
    expect(recap(two)!.met).toBe(false);
    expect(recap(two, { targetDays: 2 })!.met).toBe(true);
  });

  it("una meta imposible queda null y nunca se cumple", () => {
    for (const targetDays of [0, 8, 2.5, Number.NaN])
      expect(recap([log(MON, "tennis")], { targetDays })).toMatchObject({ targetDays: null, met: false });
  });

  it("dos sesiones el mismo día cuentan un día, y las del mismo deporte se suman", () => {
    const r = recap([log(MON, "tennis", 60), log(MON, "tennis", 30), log(MON, "running", 20)], { targetDays: 2 })!;
    expect(r).toMatchObject({ activeDays: 1, met: false, minutes: 110, cardioDays: 1 });
    expect(r.days[0]!.sports.map((s) => [s.sportId, s.durationMin])).toEqual([["tennis", 90], ["running", 20]]);
    expect(r.main.every((m) => m.days === 1)).toBe(true);
  });

  it("dice qué grupos faltaron solo si se conoce todo el trabajo", () => {
    expect(recap([log(MON, "football")])!.untouched).toEqual(["chest", "back", "shoulders", "arms", "core"]);
    expect(recap([log(MON, "football"), log("2026-12-08", "gym")])!.untouched).toBeNull();
    expect(recap([log(MON, "football"), log("2026-12-08", "bodyweight")])!.untouched).toBeNull();
    expect(
      recap([log(MON, "gym")], { gym: [{ date: MON, rows: [row("Sentadilla"), row("Mi ejercicio raro")] }] })!.untouched,
    ).toBeNull();
  });

  it("ordena los grupos principales por cantidad de días", () => {
    const r = recap([log(MON, "swimming"), log("2026-12-08", "football"), log("2026-12-09", "football"), log("2026-12-10", "hiking")])!;
    expect(r.main.map((m) => m.days)).toEqual([3, 3, 3, 2, 1, 1, 1, 1]);
    expect(r.main[3]!.group).toBe("hamstrings");
  });

  it("los registros inválidos o futuros no cuentan", () => {
    const bad = [log("2026-12-08", "tennis", 0), log("2026-12-09", "tennis", -10), log("2026-12-10", "tennis", Number.NaN)];
    const future = log("2026-12-12", "tennis");
    expect(recap([log(MON, "tennis"), ...bad, future], { today: "2026-12-11" })).toMatchObject({ activeDays: 1, minutes: 60, met: false });
    expect(recap([...bad, future], { today: "2026-12-11" })).toBeNull();
  });

  it("una semana que cruza de mes y de año cuenta todos sus días", () => {
    const logs = [log("2026-12-28", "tennis"), log("2026-12-31", "tennis"), log("2027-01-01", "tennis"), log("2027-01-03", "tennis"), log("2027-01-04", "tennis")];
    const r = recap(logs, { weekStart: "2026-12-28", today: "2027-01-05", targetDays: 4 })!;
    expect(r).toMatchObject({ activeDays: 4, met: true, minutes: 240 });
  });

  it("compara los días con la semana anterior, o null si esa no tuvo registros válidos", () => {
    const now = [log(MON, "tennis")];
    expect(recap([...now, log("2026-11-30", "tennis"), log("2026-12-06", "tennis"), log("2026-12-06", "gym")])!.daysVsPrevious).toBe(-1);
    expect(recap([...now, log("2026-11-29", "tennis"), log("2026-12-01", "tennis", 0)])!.daysVsPrevious).toBeNull();
  });
});
