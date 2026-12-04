import { describe, expect, it } from "vitest";
import { datesOfWeek } from "./dates";
import { RULES, validatePlan } from "./rules";
import type { Constraints, PlannedSession, ValidationResult } from "./types";

// Test de ejemplo de la fase 0: confirma que Vitest corre en el monorepo.
// En la fase 2, el subagente test-writer escribe aquí los tests reales (TDD).
describe("RULES", () => {
  it("exige al menos un día de descanso por semana", () => {
    expect(RULES.minRestDaysPerWeek).toBeGreaterThanOrEqual(1);
  });

  it("limita el aumento de carga semanal a un valor conservador", () => {
    expect(RULES.maxWeeklyLoadIncrease).toBeGreaterThan(0);
    expect(RULES.maxWeeklyLoadIncrease).toBeLessThanOrEqual(0.15);
  });
});

describe("validatePlan — calendario (ADR 0012)", () => {
  const MON = "2026-12-07";
  const WED = "2026-12-09";
  const THU = "2026-12-10";
  const constraints = (extra: Partial<Constraints> = {}): Constraints => ({
    weekStart: MON,
    fromDate: MON,
    availableDates: datesOfWeek(MON),
    maxWeeklyLoad: 2000,
    minRestDays: 1,
    maxConsecutiveHardDays: 2,
    carryHardStreak: 0,
    ...extra,
  });
  const session = (date: string, extra: Partial<PlannedSession> = {}): PlannedSession => ({
    date, sportId: "swimming", durationMin: 45, intensity: "moderate", status: "pending", ...extra,
  });
  const rules = (r: ValidationResult) => (r.ok ? [] : r.violations.map((v) => v.rule));

  describe("no_hard_day", () => {
    it("una sesión hard pendiente en un día noHard es una violación no_hard_day", () => {
      const r = validatePlan([session(WED, { intensity: "hard" })], constraints({ noHardDates: [WED] }));
      expect(r.ok).toBe(false);
      expect(rules(r)).toContain("no_hard_day");
    });

    it("la violación indica qué sesión la causa", () => {
      const r = validatePlan(
        [session(MON), session(WED, { intensity: "hard" })],
        constraints({ noHardDates: [WED] }),
      );
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.violations.find((v) => v.rule === "no_hard_day")).toMatchObject({ sessionIndex: 1 });
    });

    it("una sesión hard ya hecha (done) no viola: es lo que pasó, y bloquearía replanificar", () => {
      const r = validatePlan([session(WED, { intensity: "hard", status: "done" })], constraints({ noHardDates: [WED] }));
      expect(rules(r)).not.toContain("no_hard_day");
    });

    it("moderate o easy en un día noHard está ok", () => {
      const c = constraints({ noHardDates: [WED, THU] });
      expect(validatePlan([session(WED), session(THU, { intensity: "easy" })], c)).toEqual({ ok: true });
    });

    it("hard en un día que no es noHard está ok", () => {
      expect(validatePlan([session(THU, { intensity: "hard" })], constraints({ noHardDates: [WED] }))).toEqual({ ok: true });
    });

    it("antes de fromDate no se revisa (lo pasado no bloquea)", () => {
      const c = constraints({ fromDate: THU, noHardDates: [MON] });
      expect(validatePlan([session(MON, { intensity: "hard", status: "done" })], c)).toEqual({ ok: true });
    });

    it("una sesión hard omitida o movida en un día noHard no viola (no está activa)", () => {
      const c = constraints({ noHardDates: [WED] });
      expect(validatePlan([session(WED, { intensity: "hard", status: "skipped" })], c)).toEqual({ ok: true });
      expect(validatePlan([session(WED, { intensity: "hard", status: "moved" })], c)).toEqual({ ok: true });
    });

    it("sin noHardDates (campo omitido) no hay restricción", () => {
      expect(validatePlan([session(WED, { intensity: "hard" })], constraints())).toEqual({ ok: true });
    });
  });

  describe("away_from_home", () => {
    it("un deporte de placeBoundSports en un día fuera de casa es una violación away_from_home", () => {
      const c = constraints({ awayDates: [WED], placeBoundSports: ["swimming", "tennis"] });
      const r = validatePlan([session(WED, { sportId: "tennis" })], c);
      expect(r.ok).toBe(false);
      expect(rules(r)).toContain("away_from_home");
      if (!r.ok) expect(r.violations.find((v) => v.rule === "away_from_home")).toMatchObject({ sessionIndex: 0 });
    });

    it("una sesión ya hecha (done) de un deporte con lugar en un día fuera no viola (pudo haber piscina)", () => {
      const c = constraints({ awayDates: [WED], placeBoundSports: ["swimming"] });
      expect(rules(validatePlan([session(WED, { status: "done" })], c))).not.toContain("away_from_home");
    });

    it("una sesión skipped ahí no viola", () => {
      const c = constraints({ awayDates: [WED], placeBoundSports: ["swimming"] });
      expect(validatePlan([session(WED, { status: "skipped" })], c)).toEqual({ ok: true });
    });

    it("un deporte sin lugar (running) en un día fuera de casa está ok", () => {
      const c = constraints({ awayDates: [WED], placeBoundSports: ["swimming"] });
      expect(validatePlan([session(WED, { sportId: "running" })], c)).toEqual({ ok: true });
    });

    it("el deporte con lugar en un día en casa está ok", () => {
      const c = constraints({ awayDates: [WED], placeBoundSports: ["swimming"] });
      expect(validatePlan([session(THU)], c)).toEqual({ ok: true });
    });

    it("antes de fromDate no se revisa", () => {
      const c = constraints({ fromDate: THU, awayDates: [MON], placeBoundSports: ["swimming"] });
      expect(validatePlan([session(MON, { status: "done" })], c)).toEqual({ ok: true });
    });

    it("sin placeBoundSports no hay restricción aunque haya días fuera", () => {
      expect(validatePlan([session(WED)], constraints({ awayDates: [WED] }))).toEqual({ ok: true });
    });
  });
});
