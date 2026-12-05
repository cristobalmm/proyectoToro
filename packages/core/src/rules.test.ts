import { describe, expect, it } from "vitest";
import { datesOfWeek } from "./dates";
import { getConstraints, RULES, validatePlan } from "./rules";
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

  describe("away_from_home con awayAllowedSports (fase 2c)", () => {
    const away = (extra: Partial<Constraints> = {}) =>
      constraints({ awayDates: [WED, THU], placeBoundSports: ["swimming", "tennis"], awayAllowedSports: { [WED]: ["swimming"] }, ...extra });

    it("natación pendiente en un día fuera que la permite (hay piscina) está ok", () => {
      expect(validatePlan([session(WED)], away())).toEqual({ ok: true });
    });

    it("tenis ese mismo día sigue siendo away_from_home", () => {
      const r = validatePlan([session(WED, { sportId: "tennis" })], away());
      expect(rules(r)).toContain("away_from_home");
      if (!r.ok) expect(r.violations.find((v) => v.rule === "away_from_home")).toMatchObject({ sessionIndex: 0 });
    });

    it("el permiso es por fecha: natación otro día fuera sin permiso sigue siendo away_from_home", () => {
      expect(rules(validatePlan([session(THU)], away()))).toContain("away_from_home");
    });

    it("con natación y tenis el mismo día permitido solo para natación, solo marca la sesión de tenis", () => {
      const r = validatePlan([session(WED), session(WED, { sportId: "tennis" })], away());
      expect(r.ok).toBe(false);
      if (!r.ok) {
        const v = r.violations.filter((x) => x.rule === "away_from_home");
        expect(v.map((x) => x.sessionIndex)).toEqual([1]);
      }
    });

    it("una lista vacía para la fecha no permite nada", () => {
      expect(rules(validatePlan([session(WED)], away({ awayAllowedSports: { [WED]: [] } })))).toContain("away_from_home");
    });
  });
});

describe("validatePlan — el pasado ya viola una regla (revisión 2c-1)", () => {
  const C = getConstraints([0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: "07:00", endTime: "22:00" })), [], "2026-12-07", "2026-12-10", 600);
  const done = (date: string, intensity: "hard" | "moderate" = "hard") => ({ date, sportId: "tennis", durationMin: 30, intensity, status: "done" as const });
  const todo = (date: string, intensity: "hard" | "moderate" = "moderate") => ({ date, sportId: "running", durationMin: 30, intensity, status: "pending" as const });
  const hardStreak = [done("2026-12-07"), done("2026-12-08"), done("2026-12-09")];

  it("3 días intensos ya hechos: un trote moderado el sábado se acepta", () => {
    expect(validatePlan([...hardStreak, todo("2026-12-12")], C)).toEqual({ ok: true });
  });

  it("…pero otra sesión intensa no", () => {
    const r = validatePlan([...hardStreak, todo("2026-12-12", "hard")], C);
    expect(r.ok).toBe(false);
  });

  it("un día ya sobre el límite no impide planificar otro día, pero no se le puede sumar nada", () => {
    const heavy = [done("2026-12-08", "moderate"), done("2026-12-08", "moderate"), done("2026-12-08", "moderate")];
    expect(validatePlan([...heavy, todo("2026-12-11")], C)).toEqual({ ok: true });
    expect(validatePlan([...heavy, { ...todo("2026-12-08"), status: "pending" as const }], { ...C, fromDate: "2026-12-08" }).ok).toBe(false);
  });
});
