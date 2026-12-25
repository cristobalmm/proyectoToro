import { describe, expect, it } from "vitest";
import { addDays, datesOfWeek } from "./dates";
import { effectiveIntensity, generatePlanV2, validatePlanV2 } from "./planner";
import type { GeneratePlanV2Input, PlanContextV2 } from "./planner";
import type { Intensity, PlannedSession } from "./types";

// El motor usa la intensidad REGISTRADA de lo hecho, no solo la planificada.
// Semana: lunes 2026-12-07 … domingo 2026-12-13. "Hoy" = miércoles 2026-12-09.
const MON = "2026-12-07";
const D = (i: number) => addDays(MON, i); // 0 = lunes … 6 = domingo
const TODAY = D(2);

const context = (extra: Partial<PlanContextV2> = {}): PlanContextV2 => ({
  weekStart: MON, fromDate: TODAY, availableDates: datesOfWeek(MON), ...extra,
});
const session = (date: string, intensity: Intensity = "moderate", extra: Partial<PlannedSession> = {}): PlannedSession => ({
  date, sportId: "swimming", durationMin: 45, intensity, status: "pending", ...extra,
});
const done = (date: string, intensity: Intensity = "moderate", extra: Partial<PlannedSession> = {}) =>
  session(date, intensity, { status: "done", ...extra });
const FOOTBALL_OR_RUN: Partial<PlannedSession> = { sportId: "football", alt: { sportId: "running", durationMin: 30 } };

const warning = (sessions: PlannedSession[], ctx: PlanContextV2, rule: string) =>
  validatePlanV2(sessions, ctx).warnings.find((w) => w.rule === rule);

describe("validatePlanV2 — hard_back_to_back con lo registrado", () => {
  it("moderada hecha ayer y registrada exigente + exigente hoy: advierte sobre la pendiente", () => {
    const ctx = context({ loggedIntensity: { [D(1)]: { swimming: "hard" } } });
    expect(warning([done(D(1)), session(TODAY, "hard")], ctx, "hard_back_to_back")?.sessionIndexes).toEqual([1]);
  });

  it("exigente hecha ayer pero registrada suave + exigente hoy: valida limpio", () => {
    const ctx = context({ loggedIntensity: { [D(1)]: { swimming: "easy" } } });
    expect(validatePlanV2([done(D(1), "hard"), session(TODAY, "hard"), session(D(4))], ctx)).toMatchObject({ ok: true, warnings: [] });
  });

  it("si hiciste el plan B, cuenta la intensidad registrada del plan B", () => {
    const list = [done(D(1), "hard", FOOTBALL_OR_RUN), session(TODAY, "hard"), session(D(4))];
    const ctx = context({ loggedIntensity: { [D(1)]: { running: "easy" } } });
    expect(warning(list, ctx, "hard_back_to_back")).toBeUndefined();
  });

  it("un registro exigente ayer sin sesión en el plan también cuenta como día exigente", () => {
    const ctx = context({ loggedIntensity: { [D(1)]: { tennis: "hard" } } });
    expect(warning([session(TODAY, "hard"), session(D(4)), session(D(6))], ctx, "hard_back_to_back")?.sessionIndexes).toEqual([0]);
  });

  it("una pendiente usa siempre la planificada, aunque haya un registro suave ese día", () => {
    const ctx = context({ loggedIntensity: { [TODAY]: { swimming: "easy" } } });
    expect(warning([session(TODAY, "hard"), session(D(3), "hard")], ctx, "hard_back_to_back")?.sessionIndexes).toEqual([0, 1]);
  });
});

describe("validatePlanV2 — too_many_hard con lo registrado", () => {
  const ctx = context({ loggedIntensity: { [D(0)]: { swimming: "hard" } } });

  it("una moderada registrada exigente ocupa la cuota de 1 cada 3", () => {
    expect(warning([done(D(0)), session(D(3), "hard"), session(D(5))], ctx, "too_many_hard")?.sessionIndexes).toEqual([1]);
  });

  it("si la hecha es editada por ti, no cuenta para la cuota del motor", () => {
    const list = [done(D(0), "moderate", { editedByUser: true }), session(D(3), "hard"), session(D(5))];
    expect(warning(list, ctx, "too_many_hard")).toBeUndefined();
  });
});

describe("generatePlanV2 — con lo registrado", () => {
  const gen = (o: Partial<GeneratePlanV2Input>) =>
    generatePlanV2({ targetDays: 4, sports: [{ sportId: "swimming", typicalDurationMin: 45 }], context: context(), ...o }).sessions;
  const hardCount = (xs: PlannedSession[]) => xs.filter((s) => s.intensity === "hard").length;
  const loggedHardTue = { [D(1)]: { swimming: "hard" as const } };

  it("tras una moderada registrada exigente, el día siguiente es suave de recuperación y la cuota queda usada", () => {
    const ctx = context({ availableDates: [TODAY, D(4), D(6)], loggedIntensity: loggedHardTue });
    const out = gen({ existingSessions: [done(D(1))], context: ctx });
    expect(out.map((s) => s.date)).toEqual([TODAY, D(4), D(6)]);
    expect(out[0]).toMatchObject({ intensity: "easy", purpose: "recovery" });
    expect(hardCount(out)).toBe(0); // floor(4/3) = 1, ya hecha
  });

  it("si la cuota alcanza para otra exigente, va más adelante y no al día siguiente", () => {
    const ctx = context({ availableDates: [TODAY, D(3), D(4), D(6)], loggedIntensity: loggedHardTue });
    const out = gen({ targetDays: 6, existingSessions: [done(D(0)), done(D(1))], context: ctx });
    expect(out[0]).toMatchObject({ date: TODAY, intensity: "easy", purpose: "recovery" });
    expect(hardCount(out)).toBe(1); // floor(6/3) = 2, una ya hecha
  });

  it("una exigente registrada suave libera la cuota", () => {
    const ctx = context({ availableDates: [D(3), D(5)], loggedIntensity: { [D(1)]: { swimming: "easy" } } });
    expect(hardCount(gen({ targetDays: 3, existingSessions: [done(D(1), "hard")], context: ctx }))).toBe(1);
  });

  it("un registro exigente ayer sin sesión en el plan también deja hoy suave", () => {
    const ctx = context({ availableDates: [TODAY, D(4), D(6)], loggedIntensity: { [D(1)]: { tennis: "hard" } } });
    expect(gen({ trainedDates: [D(1)], context: ctx })[0]).toMatchObject({ date: TODAY, intensity: "easy", purpose: "recovery" });
  });

  it("sin loggedIntensity (o vacío) genera lo mismo: manda lo planificado", () => {
    const existingSessions = [done(D(1), "hard")];
    const availableDates = [TODAY, D(4), D(6)];
    const without = gen({ existingSessions, context: context({ availableDates }) });
    expect(without.map((s) => s.intensity)).toEqual(["easy", "moderate", "moderate"]);
    expect(gen({ existingSessions, context: context({ availableDates, loggedIntensity: {} }) })).toEqual(without);
  });

  it("propiedad: lo generado junto a lo existente siempre valida limpio, y tras un día exigente toca suave", () => {
    const LEVELS: Intensity[] = ["easy", "moderate", "hard"];
    const said = [undefined, ...LEVELS];
    // "none": hubo registro ese martes, pero ninguna sesión del plan.
    for (const mon of LEVELS) for (const tue of [...LEVELS, "none" as const]) for (const monLog of said) for (const tueLog of said)
      for (const targetDays of [3, 4, 5, 6, 7]) for (const availableDates of [datesOfWeek(MON), [TODAY, D(3), D(5)]]) {
        const label = JSON.stringify({ mon, tue, monLog, tueLog, targetDays, availableDates });
        const existing = [done(D(0), mon), ...(tue === "none" ? [] : [done(D(1), tue)])];
        const ctx = context({
          availableDates,
          loggedIntensity: {
            ...(monLog ? { [D(0)]: { swimming: monLog } } : {}),
            ...(tueLog ? { [D(1)]: { swimming: tueLog } } : {}),
          },
        });
        const out = gen({ targetDays, existingSessions: existing, trainedDates: [D(0), D(1)], context: ctx });
        expect(out.length, label).toBeGreaterThan(0);
        expect(validatePlanV2([...existing, ...out], ctx), label).toMatchObject({ ok: true });
        const today = out.find((s) => s.date === TODAY);
        if (today && (tueLog ?? tue) === "hard") expect(today, label).toMatchObject({ intensity: "easy", purpose: "recovery" });
      }
  });
});

describe("effectiveIntensity — cada sesión por su propio registro", () => {
  it("dos del mismo deporte el mismo día no se contagian", () => {
    const ctx = { weekStart: "2026-12-07", fromDate: "2026-12-09", availableDates: [], loggedIntensity: { "2026-12-07": { swimming: "hard" as const } } };
    const swim = { date: "2026-12-07", sportId: "swimming", durationMin: 45, intensity: "hard" as const, status: "done" as const };
    expect(effectiveIntensity({ ...swim, loggedIntensity: "easy" }, ctx)).toBe("easy");
    expect(effectiveIntensity(swim, ctx)).toBe("hard");
    // Una pendiente nunca tiene registro.
    expect(effectiveIntensity({ ...swim, status: "pending", intensity: "moderate", loggedIntensity: "hard" }, ctx)).toBe("moderate");
  });
});
